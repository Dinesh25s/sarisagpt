import pytest
from fastapi.testclient import TestClient

from api.main import app
from benchmarks.sarisabench.runner import run_sarisabench
from sarisa.verification.dataset_exporter import export_verified_traces_jsonl


def test_sarisabench_executable_suite() -> None:
    report = run_sarisabench()
    assert report.total_cases >= 18
    assert report.passed_cases == report.total_cases
    assert report.pass_rate_pct == 100.0
    assert len(report.comparative_routes) == 11
    assert "safety" in report.by_domain
    assert "reliability" in report.by_domain


def test_opt_in_dataset_exporter_and_redaction() -> None:
    with pytest.raises(PermissionError):
        export_verified_traces_jsonl([{"prompt": "hi", "verified_response": "ok"}], opted_in=False)

    jsonl = export_verified_traces_jsonl(
        [{"prompt": "Use key sk-1234567890abcdef123456", "verified_response": "Done", "domain": "robotics"}],
        opted_in=True,
    )
    assert "[REDACTED]" in jsonl
    assert "robotics" in jsonl


def test_fastapi_endpoints_end_to_end() -> None:
    client = TestClient(app)

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["actuation_locked"] is True

    m = client.post("/v1/math/solve", json={"expr_str": "x^2 + 2*x", "operation": "diff", "eval_at": 3.0})
    assert m.status_code == 200
    assert m.json()["numeric_eval"] == pytest.approx(8.0, abs=1e-5)

    ekf = client.post("/v1/robotics/ekf-landing", json={})
    assert ekf.status_code == 200
    assert ekf.json()["ekf_rmse_m"] < ekf.json()["raw_gps_rmse_m"]

    bench = client.post("/v1/bench/run")
    assert bench.status_code == 200
    assert bench.json()["passed_cases"] == bench.json()["total_cases"]
