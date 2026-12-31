import asyncio
import json
from pathlib import Path
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient

from api import main as api_main
from sarisa.coding.agent import CodeWorkspaceAgent
from sarisa.core.config import SarisaSettings
from sarisa.model_gateway.gateway import GatewayMessage, GatewayRequest, ModelGateway
from sarisa.observability.ledger import UsageLedger
from sarisa.research.engine import ResearchEngine


def test_gateway_openai_tools_and_null_content_handling() -> None:
    captured_payloads: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        captured_payloads.append(body)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "finish_reason": "tool_calls",
                        "message": {
                            "role": "assistant",
                            "content": None,
                            "tool_calls": [
                                {
                                    "id": "call_abc",
                                    "type": "function",
                                    "function": {"name": "ekf_sim", "arguments": '{"gust": 1.2}'},
                                }
                            ],
                        },
                    }
                ],
                "usage": {"prompt_tokens": 50, "completion_tokens": 12},
            },
        )

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient

    class PatchedClient(orig_client):  # type: ignore[misc]
        def __init__(self, *args, **kwargs):  # type: ignore[no-untyped-def]
            kwargs["transport"] = transport
            super().__init__(*args, **kwargs)

    tools = [
        {
            "type": "function",
            "function": {"name": "ekf_sim", "description": "Run EKF", "parameters": {"type": "object"}},
        }
    ]
    gw = ModelGateway(settings=SarisaSettings(openrouter_api_key="test-key"), ledger=UsageLedger())

    with patch("sarisa.model_gateway.gateway.httpx.AsyncClient", PatchedClient):
        resp_tools = asyncio.run(
            gw.complete(
                GatewayRequest(
                    messages=[GatewayMessage(role="user", content="Simulate landing")],
                    preferred_model="Qwen/Qwen4-35B-A3B",
                    tools=tools,
                    tool_choice="auto",
                )
            )
        )
        # Qwen2.5-Coder on OpenRouter does not support tool calling -> must omit tools cleanly
        resp_no_tools = asyncio.run(
            gw.complete(
                GatewayRequest(
                    messages=[GatewayMessage(role="user", content="Write script")],
                    preferred_model="Qwen/Qwen2.5-Coder-32B-Instruct",
                    fallback_models=[],
                    tools=tools,
                )
            )
        )

    assert "tools" in captured_payloads[0]
    assert resp_tools.content == ""
    assert resp_tools.finish_reason == "tool_calls"
    assert len(resp_tools.tool_calls) == 1
    assert resp_tools.tool_calls[0]["id"] == "call_abc"

    assert "tools" not in captured_payloads[1]
    assert any("does not support native OpenAI tool calling" in w for w in resp_no_tools.warnings)


def test_gateway_upstream_sse_stream_and_shared_api_breaker(monkeypatch: pytest.MonkeyPatch) -> None:
    sse_payload = (
        'data: {"choices":[{"delta":{"content":"Joseph "}}]}\n\n'
        'data: {"choices":[{"delta":{"content":"EKF ready"}}]}\n\n'
        "data: [DONE]\n\n"
    )

    def stream_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=sse_payload, headers={"content-type": "text/event-stream"})

    stream_transport = httpx.MockTransport(stream_handler)
    orig_client = httpx.AsyncClient

    class PatchedStreamClient(orig_client):  # type: ignore[misc]
        def __init__(self, *args, **kwargs):  # type: ignore[no-untyped-def]
            kwargs["transport"] = stream_transport
            super().__init__(*args, **kwargs)

    gw = ModelGateway(settings=SarisaSettings(openrouter_api_key="test-key"), ledger=UsageLedger())

    async def collect() -> list[str]:
        return [
            chunk
            async for chunk in gw.stream_complete(
                GatewayRequest(
                    messages=[GatewayMessage(role="user", content="Hello")],
                    preferred_model="google/gemma-4-26B-A4B-it",
                )
            )
        ]

    with patch("sarisa.model_gateway.gateway.httpx.AsyncClient", PatchedStreamClient):
        chunks = asyncio.run(collect())
    assert chunks == ["Joseph ", "EKF ready"]

    # Shared API CircuitBreaker must persist failures across requests
    api_calls = {"count": 0}

    def fail_handler(_: httpx.Request) -> httpx.Response:
        api_calls["count"] += 1
        return httpx.Response(503, text="Upstream down")

    fail_transport = httpx.MockTransport(fail_handler)

    class PatchedFailClient(orig_client):  # type: ignore[misc]
        def __init__(self, *args, **kwargs):  # type: ignore[no-untyped-def]
            kwargs["transport"] = fail_transport
            super().__init__(*args, **kwargs)

    monkeypatch.setattr(api_main.settings, "openrouter_api_key", "test-key")
    api_main.circuit_breaker._failures.clear()
    api_main.circuit_breaker._opened_at.clear()
    try:
        client = TestClient(api_main.app)
        with patch("sarisa.model_gateway.gateway.httpx.AsyncClient", PatchedFailClient):
            for _ in range(2):
                client.post(
                    "/v1/gateway/complete",
                    json={
                        "messages": [{"role": "user", "content": "Ping"}],
                        "preferred_model": "google/gemma-4-26B-A4B-it",
                        "fallback_models": [],
                        "max_retries": 1,
                    },
                )
            calls_before_open = api_calls["count"]
            res_open = client.post(
                "/v1/gateway/complete",
                json={
                    "messages": [{"role": "user", "content": "Ping"}],
                    "preferred_model": "google/gemma-4-26B-A4B-it",
                    "fallback_models": [],
                    "max_retries": 0,
                },
            )
            assert api_calls["count"] == calls_before_open
            assert any("Circuit breaker OPEN" in w for w in res_open.json()["warnings"])
            metrics_snap = client.get("/metrics").json()["circuit_breakers"]
            assert metrics_snap["https://openrouter.ai/api/v1"]["status"] == "open"
    finally:
        api_main.circuit_breaker._failures.clear()
        api_main.circuit_breaker._opened_at.clear()


def test_research_subqueries_and_crossref_jats_cleaning() -> None:
    seen_queries: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        q = request.url.params.get("query") or request.url.params.get("search") or ""
        seen_queries.append(q)
        if "api.crossref.org" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "message": {
                        "items": [
                            {
                                "DOI": "10.1109/TRO.2026.42",
                                "title": ["Visual Inertial Drone Landing"],
                                "container-title": ["IEEE Transactions on Robotics"],
                                "abstract": "<jats:p>Outperforms baseline &amp; achieves 0.19m RMSE.</jats:p>",
                                "published": {"date-parts": [[2026]]},
                            }
                        ]
                    }
                },
            )
        return httpx.Response(
            200,
            text="""<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>""",
        )

    transport = httpx.MockTransport(handler)
    orig_client = httpx.AsyncClient

    class PatchedClient(orig_client):  # type: ignore[misc]
        def __init__(self, *args, **kwargs):  # type: ignore[no-untyped-def]
            kwargs["transport"] = transport
            super().__init__(*args, **kwargs)

    engine = ResearchEngine(timeout_sec=5.0)
    with patch("sarisa.research.engine.httpx.AsyncClient", PatchedClient):
        report = asyncio.run(
            engine.search(
                "Extended Kalman Filter autonomous drone landing",
                sources=["arxiv", "crossref"],
            )
        )

    assert len(report.planned_subqueries) == 2
    assert len(seen_queries) == 3  # arxiv + crossref primary, plus arxiv secondary benchmark ablation subquery
    assert len(report.papers) == 1
    assert report.papers[0].abstract == "Outperforms baseline & achieves 0.19m RMSE."


def test_code_git_approval_gate_disposable_snapshot_and_all_new_endpoints(tmp_path: Path) -> None:
    agent = CodeWorkspaceAgent(workspace_root=tmp_path, timeout_sec=10)
    agent.write_file("sample.py", "def ok() -> int:\n    return 42\n")
    snap_res = agent.run_sandbox_command("python_syntax", "sample.py", isolated_snapshot=True)
    assert snap_res.passed is True
    assert not (tmp_path / "__pycache__").exists()

    client = TestClient(api_main.app)

    assert client.post("/v1/code/git/branch", json={"branch_name": "feat/x", "human_approved": False}).status_code == 403
    assert client.post("/v1/code/git/branch", json={"branch_name": "-rf", "human_approved": True}).status_code == 403
    assert (
        client.post(
            "/v1/code/git/commit",
            json={"message": "wip", "paths": ["README.md"], "human_approved": False},
        ).status_code
        == 403
    )

    assert client.post("/v1/math/linear-system", json={"a_matrix": [[4, 1], [1, 3]], "b_vector": [1, 2]}).status_code == 200
    assert client.post("/v1/math/qp", json={"q_matrix": [[2, 0], [0, 2]], "c_vector": [-4, -6]}).status_code == 200
    assert client.post("/v1/physics/dimensions", json={"lhs_unit": "N*m", "rhs_unit": "kg*m^2/s^2"}).json()["consistent"] is True
    assert client.post("/v1/physics/oscillator", json={"mass_kg": 1.5, "stiffness_k": 24, "damping_c": 1.2}).status_code == 200
    assert client.post("/v1/physics/rotor_hover", json={"mass_kg": 2.5, "rotor_count": 4}).status_code == 200
    assert client.post("/v1/robotics/inertia", json={"shape": "cylinder", "axis": "x"}).json()["validation"]["valid"] is True
    assert client.post("/v1/robotics/ik-2dof", json={"l1_m": 1.0, "l2_m": 0.8, "target_x_m": 1.1, "target_y_m": 0.7}).json()["reachable"] is True
    assert client.post("/v1/robotics/pid-step", json={"kp": 14.0, "ki": 3.5, "kd": 6.0}).json()["stable"] is True
    assert client.post("/v1/robotics/mpc-2d", json={"initial_pos": 2.0, "horizon": 14, "u_max": 3.0}).json()["converged"] is True
