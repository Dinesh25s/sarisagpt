from __future__ import annotations

import hmac
import json
import logging
import time
from typing import Any, Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from benchmarks.sarisabench.runner import run_sarisabench
from sarisa.agents.orchestrator import LabOrchestrator
from sarisa.coding.agent import CodeWorkspaceAgent
from sarisa.core.config import get_settings
from sarisa.knowledge.rag import KnowledgeIndex
from sarisa.mathematics.engine import MathVerifier
from sarisa.memory.db_store import get_db_repository
from sarisa.memory.store import get_memory_store
from sarisa.model_gateway.gateway import (
    CircuitBreaker,
    GatewayMessage,
    GatewayRequest,
    ModelGateway,
)
from sarisa.model_gateway.registry import list_models
from sarisa.observability.ledger import get_usage_ledger
from sarisa.physics.engine import PhysicsEngine
from sarisa.research.engine import ResearchEngine
from sarisa.robotics.engine import RoboticsAnalyzer, compute_urdf_inertia
from sarisa.routing.router import RoutingMode
from sarisa.security.guards import SlidingWindowRateLimiter, validate_upload_metadata
from sarisa.simulation.ekf_precision_landing import EkfLandingConfig, run_ekf_precision_landing
from sarisa.verification.dataset_exporter import export_verified_traces_jsonl

app = FastAPI(title="SarisaGPT Research Laboratory API", version="2.0.0")
logger = logging.getLogger("sarisa.api")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

settings = get_settings()
allowed_origins = [o.strip() for o in settings.cors_allowed_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "x-sarisa-internal-key", "X-Request-ID"],
)

rate_limiter = SlidingWindowRateLimiter(max_requests=settings.rate_limit_rpm, window_seconds=60)


@app.middleware("http")
async def security_and_observability_middleware(request: Request, call_next: Any) -> Any:
    req_id = request.headers.get("X-Request-ID") or uuid4().hex[:12]
    path = request.url.path
    started = time.perf_counter()

    if path not in ("/health", "/ready"):
        client_host = request.client.host if request.client else "unknown"
        if not rate_limiter.allow(client_host):
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Retry shortly.", "request_id": req_id},
                headers={"Retry-After": "60", "X-Request-ID": req_id},
            )
        expected_key = (settings.internal_api_key or "").strip()
        if expected_key:
            provided_key = request.headers.get("x-sarisa-internal-key", "").strip()
            if not provided_key or not hmac.compare_digest(provided_key, expected_key):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Missing or invalid x-sarisa-internal-key.", "request_id": req_id},
                    headers={"X-Request-ID": req_id},
                )

    response = await call_next(request)
    dur_ms = round((time.perf_counter() - started) * 1000.0, 2)
    response.headers["X-Request-ID"] = req_id
    logger.info(
        json.dumps(
            {
                "event": "http_request",
                "request_id": req_id,
                "method": request.method,
                "path": path,
                "status": response.status_code,
                "duration_ms": dur_ms,
            }
        )
    )
    return response


db_repo = get_db_repository()
get_memory_store().attach_repo(db_repo)
get_usage_ledger().attach_repo(db_repo)
orchestrator = LabOrchestrator()
math_verifier = MathVerifier()
physics_engine = PhysicsEngine()
robotics_analyzer = RoboticsAnalyzer(settings=settings)
research_engine = ResearchEngine(settings=settings)
code_agent = CodeWorkspaceAgent(
    workspace_root=settings.workspace_root,
    timeout_sec=max(25, settings.code_sandbox_timeout_sec),
)
knowledge_index = KnowledgeIndex(repo=db_repo)
circuit_breaker = CircuitBreaker()
model_gateway = ModelGateway(
    settings=settings,
    ledger=get_usage_ledger(),
    breaker=circuit_breaker,
)


class RouteBody(BaseModel):
    prompt: str
    mode: RoutingMode = RoutingMode.AUTO
    pinned_model: str | None = None
    allow_restricted: bool = False


class MathBody(BaseModel):
    expr_str: str
    operation: str = "simplify"
    variable: str = "x"
    eval_at: float | None = None
    lower_bound: float | None = None
    upper_bound: float | None = None


class DimensionsBody(BaseModel):
    lhs_unit: str
    rhs_unit: str


class OscillatorBody(BaseModel):
    mass_kg: float = 1.8
    stiffness_k: float = 36.0
    damping_c: float = 6.0
    x0_m: float = 0.5
    duration_s: float = 4.0


class RotorBody(BaseModel):
    mass_kg: float = 2.5
    rotor_count: int = 4
    prop_diameter_m: float = 0.38
    rpm: float = 6500.0


class ResearchBody(BaseModel):
    query: str
    limit_per_source: int = 4
    sources: list[str] | None = None


class UrdfBody(BaseModel):
    xml_content: str


class SandboxRunBody(BaseModel):
    command_key: str
    target_arg: str | None = None
    isolated_snapshot: bool | None = None


class GitBranchBody(BaseModel):
    branch_name: str
    human_approved: bool = False


class GitCommitBody(BaseModel):
    message: str
    paths: list[str]
    human_approved: bool = False


class ExportJsonlBody(BaseModel):
    opted_in: bool = False
    records: list[dict[str, Any]] = Field(default_factory=list)


class ProjectCreateBody(BaseModel):
    name: str
    domain: str = "robotics"
    description: str = ""
    pinned_model: str | None = None
    default_mode: str = "auto"
    tags: list[str] = Field(default_factory=list)


class PinModelBody(BaseModel):
    pinned_model: str | None = None


class RagPageBody(BaseModel):
    page: int = 1
    text: str


class RagIngestBody(BaseModel):
    filename: str
    pages: list[RagPageBody]
    collection: str = "default"
    size_bytes: int | None = None


class RagSearchBody(BaseModel):
    query: str
    collection: str | None = None
    top_k: int = 5
    latest_only: bool = True


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.version,
        "actuation_locked": not settings.allow_physical_hardware_control,
    }


@app.get("/ready")
def ready() -> Any:
    db_ok = db_repo.ping()
    payload = {
        "ready": db_ok,
        "database_connected": db_ok,
        "providers_configured": {
            "openrouter": bool(settings.openrouter_api_key),
            "huggingface": bool(settings.hf_token),
            "groq": bool(settings.groq_api_key),
            "openai_compat": bool(settings.openai_compat_base_url),
        },
        "actuation_locked": not settings.allow_physical_hardware_control,
    }
    if not db_ok:
        return JSONResponse(status_code=503, content=payload)
    return payload


@app.get("/metrics")
def metrics() -> dict[str, object]:
    summary = get_usage_ledger().summary(settings)
    return {
        "service": settings.app_name,
        "version": settings.version,
        "documents_indexed": len(knowledge_index.documents),
        "chunks_indexed": len(knowledge_index.chunks),
        "projects_count": len(get_memory_store().list_projects()),
        "usage": summary,
        "circuit_breakers": circuit_breaker.snapshot(),
        "actuation_locked": not settings.allow_physical_hardware_control,
    }


@app.get("/v1/models")
def api_models() -> dict[str, object]:
    return {"models": [m.model_dump() for m in list_models(include_restricted=True)]}


@app.post("/v1/gateway/route")
def api_route(body: RouteBody) -> dict[str, object]:
    summary = orchestrator.plan(
        prompt=body.prompt,
        mode=body.mode,
        pinned_model=body.pinned_model,
        allow_restricted=body.allow_restricted,
    )
    return summary.model_dump()


@app.post("/v1/gateway/complete")
async def api_complete(req: GatewayRequest) -> dict[str, object]:
    if not req.messages:
        req.messages = [GatewayMessage(role="user", content="Ping")]
    resp = await model_gateway.complete(req)
    return resp.model_dump()


@app.post("/v1/gateway/stream")
async def api_stream_complete(req: GatewayRequest) -> StreamingResponse:
    if not req.messages:
        req.messages = [GatewayMessage(role="user", content="Ping")]

    async def _sse_generator() -> Any:
        async for ev in model_gateway.stream_events(req):
            yield f"data: {json.dumps(ev)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        _sse_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/v1/analytics/usage")
def api_usage() -> dict[str, object]:
    return get_usage_ledger().summary(settings)


@app.get("/v1/projects")
def api_list_projects() -> dict[str, object]:
    return {"projects": [p.model_dump(mode="json") for p in get_memory_store().list_projects()]}


@app.post("/v1/projects")
def api_create_project(body: ProjectCreateBody) -> dict[str, object]:
    proj = get_memory_store().create_project(
        name=body.name,
        domain=body.domain,
        description=body.description,
        pinned_model=body.pinned_model,
        default_mode=body.default_mode,
        tags=body.tags,
    )
    return {"project": proj.model_dump(mode="json")}


@app.patch("/v1/projects/{project_id}/pin-model")
def api_pin_project_model(project_id: str, body: PinModelBody) -> dict[str, object]:
    proj = get_memory_store().pin_model(project_id, body.pinned_model)
    if proj is None:
        raise HTTPException(status_code=404, detail=f"Project {project_id} not found")
    return {"project": proj.model_dump(mode="json")}


@app.post("/v1/rag/ingest")
def api_rag_ingest(body: RagIngestBody) -> dict[str, object]:
    raw_pages = [(p.page, p.text) for p in body.pages]
    est_bytes = body.size_bytes if body.size_bytes is not None else sum(len(t.encode("utf-8")) for _, t in raw_pages)
    ok, reason = validate_upload_metadata(body.filename, est_bytes, max_mb=settings.upload_max_mb)
    if not ok:
        raise HTTPException(status_code=400, detail=reason)
    doc, dup = knowledge_index.ingest_pages(
        filename=body.filename,
        pages=raw_pages,
        collection=body.collection,
    )
    doc_chunks = [c.model_dump(mode="json") for c in knowledge_index.chunks if c.doc_id == doc.doc_id]
    return {
        "duplicate_skipped": dup,
        "document": doc.model_dump(mode="json"),
        "chunk_count": doc.chunk_count,
        "chunks": doc_chunks,
    }


@app.post("/v1/rag/search")
def api_rag_search(body: RagSearchBody) -> dict[str, object]:
    if not body.query.strip():
        raise HTTPException(status_code=400, detail="Search query is required.")
    hits = knowledge_index.search(
        query=body.query,
        collection=body.collection,
        top_k=body.top_k,
        latest_only=body.latest_only,
    )
    return {"results": [h.model_dump(mode="json") for h in hits]}


@app.get("/v1/rag/documents")
def api_rag_documents(collection: str | None = None) -> dict[str, object]:
    docs = [
        d.model_dump(mode="json")
        for d in knowledge_index.documents.values()
        if collection is None or d.collection == collection
    ]
    return {"documents": docs}


@app.delete("/v1/rag/documents/{doc_id}")
def api_rag_delete(doc_id: str) -> dict[str, object]:
    deleted = knowledge_index.delete_document(doc_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Document {doc_id} not found")
    return {"deleted": True, "doc_id": doc_id}


@app.get("/v1/rag/export")
def api_rag_export(collection: str | None = None) -> dict[str, object]:
    return knowledge_index.export_collection(collection=collection)


@app.post("/v1/research/search")
async def api_research(body: ResearchBody) -> dict[str, object]:
    report = await research_engine.search(
        query=body.query,
        limit_per_source=body.limit_per_source,
        sources=body.sources,
    )
    return report.model_dump()


@app.get("/v1/code/tree")
def api_code_tree() -> dict[str, object]:
    return {"files": [f.model_dump() for f in code_agent.list_files()]}


@app.get("/v1/code/read")
def api_code_read(path: str) -> dict[str, object]:
    try:
        return {"path": path, "content": code_agent.read_file(path)}
    except (PermissionError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/v1/code/git")
def api_code_git() -> dict[str, object]:
    return code_agent.git_inspect()


class CodeLoopBody(BaseModel):
    goal: str
    filename: str = "task_module.py"
    revisions: list[str] = Field(default_factory=list)
    command_key: str = "python_syntax"
    max_iterations: int = 3


@app.post("/v1/code/loop")
def api_code_loop(body: CodeLoopBody) -> dict[str, object]:
    import tempfile
    from pathlib import Path

    from sarisa.coding.agent import CodeWorkspaceAgent, CodingTaskRunner

    if not body.revisions:
        raise HTTPException(status_code=400, detail="At least one candidate revision is required.")
    sandbox_parent = settings.workspace_root / "workspace_sandbox"
    sandbox_parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=sandbox_parent) as tmp_dir:
        tmp_agent = CodeWorkspaceAgent(workspace_root=Path(tmp_dir), timeout_sec=settings.code_sandbox_timeout_sec)
        runner = CodingTaskRunner(tmp_agent, max_iterations=body.max_iterations)
        res = runner.run_loop(
            goal=body.goal,
            target_path=Path(body.filename).name,
            revisions=body.revisions,
            command_key=body.command_key,
        )
        return res.model_dump()


@app.post("/v1/code/run")
def api_code_run(body: SandboxRunBody) -> dict[str, object]:
    try:
        use_snapshot = (
            body.isolated_snapshot
            if body.isolated_snapshot is not None
            else body.command_key in {"pytest", "ruff", "mypy"}
        )
        res = code_agent.run_sandbox_command(
            body.command_key,
            body.target_arg,
            isolated_snapshot=use_snapshot,
        )
        return res.model_dump()
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/v1/code/git/branch")
def api_code_git_branch(body: GitBranchBody) -> dict[str, object]:
    try:
        return code_agent.prepare_git_branch(
            body.branch_name,
            require_human_approval=True,
            human_approved=body.human_approved,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@app.post("/v1/code/git/commit")
def api_code_git_commit(body: GitCommitBody) -> dict[str, object]:
    try:
        return code_agent.prepare_git_commit(
            body.message,
            body.paths,
            require_human_approval=True,
            human_approved=body.human_approved,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/math/solve")
def api_math_solve(body: MathBody) -> dict[str, object]:
    try:
        return math_verifier.solve(
            expr_str=body.expr_str,
            operation=body.operation,
            variable=body.variable,
            eval_at=body.eval_at,
            lower_bound=body.lower_bound,
            upper_bound=body.upper_bound,
        ).model_dump()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


class LinearSystemBody(BaseModel):
    a_matrix: list[list[float]]
    b_vector: list[float]


class QpBody(BaseModel):
    q_matrix: list[list[float]]
    c_vector: list[float]
    bounds: list[tuple[float, float]] | None = None


@app.post("/v1/math/linear-system")
def api_math_linear_system(body: LinearSystemBody) -> dict[str, object]:
    try:
        return math_verifier.solve_linear_system(body.a_matrix, body.b_vector)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/math/qp")
def api_math_qp(body: QpBody) -> dict[str, object]:
    try:
        return math_verifier.solve_constrained_qp(body.q_matrix, body.c_vector, bounds=body.bounds)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/physics/dimensions")
def api_physics_dimensions(body: DimensionsBody) -> dict[str, object]:
    try:
        return physics_engine.check_dimensions(body.lhs_unit, body.rhs_unit).model_dump()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/physics/oscillator")
def api_physics_oscillator(body: OscillatorBody) -> dict[str, object]:
    return physics_engine.simulate_damped_oscillator(
        mass_kg=body.mass_kg,
        stiffness_k=body.stiffness_k,
        damping_c=body.damping_c,
        x0_m=body.x0_m,
        duration_s=body.duration_s,
    ).model_dump()


@app.post("/v1/physics/rotor_hover")
def api_physics_rotor(body: RotorBody) -> dict[str, object]:
    return physics_engine.analyze_multirotor_hover(
        mass_kg=body.mass_kg,
        rotor_count=body.rotor_count,
        prop_diameter_m=body.prop_diameter_m,
        rpm=body.rpm,
    ).model_dump()


class UrdfInertiaBody(BaseModel):
    shape: Literal["box", "cylinder", "sphere"] = "cylinder"
    mass_kg: float = 2.0
    x_m: float = 0.4
    y_m: float = 0.3
    z_m: float = 0.12
    radius_m: float = 0.1
    length_m: float = 0.3
    axis: Literal["x", "y", "z"] = "z"


class Ik2DofBody(BaseModel):
    l1_m: float = 1.0
    l2_m: float = 1.0
    target_x_m: float = 1.2
    target_y_m: float = 0.8
    elbow_up: bool = False


class PidStepBody(BaseModel):
    kp: float = 12.0
    ki: float = 4.0
    kd: float = 5.5
    mass_kg: float = 1.5
    damping: float = 1.2


class MpcBody(BaseModel):
    initial_pos: float = 2.0
    initial_vel: float = 0.0
    horizon: int = 12
    u_max: float = 3.0


@app.post("/v1/robotics/urdf")
def api_robotics_urdf(body: UrdfBody) -> dict[str, object]:
    try:
        return robotics_analyzer.analyze_urdf(body.xml_content).model_dump()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/robotics/inertia")
def api_robotics_inertia(body: UrdfInertiaBody) -> dict[str, object]:
    return compute_urdf_inertia(
        shape=body.shape,
        mass_kg=body.mass_kg,
        x_m=body.x_m,
        y_m=body.y_m,
        z_m=body.z_m,
        radius_m=body.radius_m,
        length_m=body.length_m,
        axis=body.axis,
    ).model_dump()


@app.post("/v1/robotics/ik-2dof")
def api_robotics_ik(body: Ik2DofBody) -> dict[str, object]:
    return robotics_analyzer.planar_2dof_ik(
        l1_m=body.l1_m,
        l2_m=body.l2_m,
        target_x_m=body.target_x_m,
        target_y_m=body.target_y_m,
        elbow_up=body.elbow_up,
    ).model_dump()


@app.post("/v1/robotics/pid-step")
def api_robotics_pid(body: PidStepBody) -> dict[str, object]:
    return robotics_analyzer.simulate_pid_step(
        kp=body.kp,
        ki=body.ki,
        kd=body.kd,
        mass_kg=body.mass_kg,
        damping=body.damping,
    ).model_dump()


@app.post("/v1/robotics/mpc-2d")
def api_robotics_mpc(body: MpcBody) -> dict[str, object]:
    return robotics_analyzer.solve_linear_mpc_2d(
        initial_pos=body.initial_pos,
        initial_vel=body.initial_vel,
        horizon=body.horizon,
        u_max=body.u_max,
    ).model_dump()


@app.post("/v1/robotics/ekf-landing")
def api_robotics_ekf(cfg: EkfLandingConfig | None = None) -> dict[str, object]:
    return run_ekf_precision_landing(cfg).model_dump()


@app.post("/v1/bench/run")
def api_bench_run(domains: list[str] | None = None) -> dict[str, object]:
    return run_sarisabench(domains=domains).model_dump()


@app.post("/v1/bench/export-jsonl")
def api_export_jsonl(body: ExportJsonlBody) -> dict[str, object]:
    try:
        jsonl = export_verified_traces_jsonl(body.records, opted_in=body.opted_in)
        return {"jsonl": jsonl, "lines": len(jsonl.splitlines()) if jsonl else 0}
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
