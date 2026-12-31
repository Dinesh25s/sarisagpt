from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from benchmarks.sarisabench.runner import run_sarisabench
from sarisa.agents.orchestrator import LabOrchestrator
from sarisa.coding.agent import CodeWorkspaceAgent
from sarisa.core.config import get_settings
from sarisa.knowledge.rag import KnowledgeIndex
from sarisa.mathematics.engine import MathVerifier
from sarisa.memory.store import get_memory_store
from sarisa.model_gateway.gateway import GatewayMessage, GatewayRequest, ModelGateway
from sarisa.model_gateway.registry import list_models
from sarisa.observability.ledger import get_usage_ledger
from sarisa.physics.engine import PhysicsEngine
from sarisa.research.engine import ResearchEngine
from sarisa.robotics.engine import RoboticsAnalyzer
from sarisa.routing.router import RoutingMode
from sarisa.simulation.ekf_precision_landing import EkfLandingConfig, run_ekf_precision_landing
from sarisa.verification.dataset_exporter import export_verified_traces_jsonl

app = FastAPI(title="SarisaGPT Research Laboratory API", version="2.0.0")

settings = get_settings()
orchestrator = LabOrchestrator()
math_verifier = MathVerifier()
physics_engine = PhysicsEngine()
robotics_analyzer = RoboticsAnalyzer(settings=settings)
research_engine = ResearchEngine(settings=settings)
code_agent = CodeWorkspaceAgent(workspace_root=settings.workspace_root, timeout_sec=settings.code_sandbox_timeout_sec)
knowledge_index = KnowledgeIndex()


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


class ExportJsonlBody(BaseModel):
    opted_in: bool = False
    records: list[dict[str, Any]] = Field(default_factory=list)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.version,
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
    gw = ModelGateway(settings=settings)
    if not req.messages:
        req.messages = [GatewayMessage(role="user", content="Ping")]
    resp = await gw.complete(req)
    return resp.model_dump()


@app.get("/v1/analytics/usage")
def api_usage() -> dict[str, object]:
    return get_usage_ledger().summary(settings)


@app.get("/v1/projects")
def api_list_projects() -> dict[str, object]:
    return {"projects": [p.model_dump(mode="json") for p in get_memory_store().list_projects()]}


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


@app.post("/v1/code/run")
def api_code_run(body: SandboxRunBody) -> dict[str, object]:
    try:
        res = code_agent.run_sandbox_command(body.command_key, body.target_arg)
        return res.model_dump()
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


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


@app.post("/v1/robotics/urdf")
def api_robotics_urdf(body: UrdfBody) -> dict[str, object]:
    try:
        return robotics_analyzer.analyze_urdf(body.xml_content).model_dump()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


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
