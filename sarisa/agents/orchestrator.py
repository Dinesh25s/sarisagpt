from __future__ import annotations

from pydantic import BaseModel, Field

from sarisa.reasoning.workflow import ReasoningTrace, WorkflowEngine
from sarisa.routing.router import RoutingDecision, RoutingMode, SarisaRouter
from sarisa.security.guards import sanitize_untrusted_text


class OrchestrationSummary(BaseModel):
    routing: RoutingDecision
    trace: ReasoningTrace
    injection_flagged: bool
    sanitized_context: str | None = None
    recommended_next_tools: list[str] = Field(default_factory=list)


class LabOrchestrator:
    """Binds Sarisa Core routing, security screening, and 12-step workflow planning."""

    def __init__(self) -> None:
        self.router = SarisaRouter()
        self.workflow = WorkflowEngine(max_iterations=3, time_budget_sec=30.0)

    def plan(
        self,
        prompt: str,
        mode: RoutingMode = RoutingMode.AUTO,
        pinned_model: str | None = None,
        attached_context: str = "",
        allow_restricted: bool = False,
    ) -> OrchestrationSummary:
        routing = self.router.route(
            prompt=prompt,
            mode=mode,
            pinned_model=pinned_model,
            allow_restricted=allow_restricted,
        )
        san = sanitize_untrusted_text(attached_context, source_label="workspace_attachment") if attached_context else None
        recommended: list[str] = []
        if routing.resolved_mode == RoutingMode.DEEP_RESEARCH:
            recommended = ["research_search", "hybrid_rag_search"]
        elif routing.resolved_mode == RoutingMode.CODE_AGENT:
            recommended = ["workspace_diff", "sandbox_test_runner"]
        elif routing.resolved_mode == RoutingMode.MATHEMATICS:
            recommended = ["sympy_solver", "equation_verifier"]
        elif routing.resolved_mode == RoutingMode.PHYSICS:
            recommended = ["dimensional_checker", "rk4_integrator"]
        elif routing.resolved_mode == RoutingMode.ROBOTICS_LAB:
            recommended = ["ekf_precision_landing", "urdf_ros2_inspector"]

        trace = self.workflow.build_trace(
            {
                1: ("completed", routing.rationale),
                2: ("completed", f"Selected `{routing.primary_model}` in `{routing.resolved_mode}` mode."),
                3: (
                    "completed",
                    "Sanitized untrusted attachment context." if san else "No external attachment attached.",
                ),
                5: ("completed", f"Prepared specialist toolset: {', '.join(recommended) or 'general'}"),
            }
        )
        return OrchestrationSummary(
            routing=routing,
            trace=trace,
            injection_flagged=san.injection_detected if san else False,
            sanitized_context=san.wrapped_text if san else None,
            recommended_next_tools=recommended,
        )
