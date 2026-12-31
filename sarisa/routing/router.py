from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.model_gateway.registry import MODEL_REGISTRY


class RoutingMode(StrEnum):
    AUTO = "auto"
    FAST = "fast"
    THINK = "think"
    DEEP_THINK = "deep_think"
    DEEP_RESEARCH = "deep_research"
    CODE_AGENT = "code_agent"
    MATHEMATICS = "mathematics"
    PHYSICS = "physics"
    ROBOTICS_LAB = "robotics_lab"
    EXPERT = "expert"
    LOCAL_PRIVATE = "local_private"


class ModeExecutionProfile(BaseModel):
    primary_model: str
    fallback_models: list[str]
    temperature: float
    max_tokens: int
    intended_tools: list[str]
    specialist_prefix: str


class RoutingDecision(BaseModel):
    requested_mode: RoutingMode
    resolved_mode: RoutingMode
    primary_model: str
    fallback_models: list[str]
    temperature: float
    max_tokens: int
    intended_tools: list[str]
    specialist_prefix: str
    pinned: bool = False
    complexity_score: float = Field(ge=0.0, le=1.0)
    estimated_cost_tier: str
    allow_restricted: bool = False
    rationale: str
    warnings: list[str] = Field(default_factory=list)


MODE_PROFILES: dict[RoutingMode, ModeExecutionProfile] = {
    RoutingMode.FAST: ModeExecutionProfile(
        primary_model="google/gemma-4-26B-A4B-it",
        fallback_models=["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214", "SmolLM2-360M-Instruct-q4f32_1-MLC"],
        temperature=0.2,
        max_tokens=1024,
        intended_tools=["hybrid_rag_search"],
        specialist_prefix="Fast robotics & telemetry assistant: concise, tool-grounded answers.",
    ),
    RoutingMode.THINK: ModeExecutionProfile(
        primary_model="deepseek-ai/DeepSeek-V4.1-Flash-1214",
        fallback_models=["Qwen/Qwen4-35B-A3B", "google/gemma-4-26B-A4B-it"],
        temperature=0.25,
        max_tokens=2048,
        intended_tools=["hybrid_rag_search", "project_memory"],
        specialist_prefix="Structured analytical robotics & systems architect.",
    ),
    RoutingMode.DEEP_THINK: ModeExecutionProfile(
        primary_model="Qwen/Qwen4-35B-A3B",
        fallback_models=["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1-0528"],
        temperature=0.18,
        max_tokens=4096,
        intended_tools=["hybrid_rag_search", "research_search", "sympy_solver"],
        specialist_prefix="Multi-step verifier: validate equations, edge cases & assumptions cleanly.",
    ),
    RoutingMode.DEEP_RESEARCH: ModeExecutionProfile(
        primary_model="Qwen/Qwen4-35B-A3B",
        fallback_models=["deepseek-ai/DeepSeek-V4.1-Flash-1214", "moonshotai/Kimi-K3.1-Pro"],
        temperature=0.15,
        max_tokens=4096,
        intended_tools=["research_search", "hybrid_rag_search", "citation_formatter"],
        specialist_prefix="Deep scientific research engine: cite only verified arXiv/OpenAlex/Crossref/S2 sources; separate facts, hypotheses & unknowns.",
    ),
    RoutingMode.CODE_AGENT: ModeExecutionProfile(
        primary_model="deepseek-ai/DeepSeek-V4.1-Flash-1214",
        fallback_models=["Qwen/Qwen4-35B-A3B", "Qwen/Qwen2.5-Coder-32B-Instruct"],
        temperature=0.1,
        max_tokens=3072,
        intended_tools=["workspace_tree", "workspace_diff", "sandbox_test_runner"],
        specialist_prefix="Scoped autonomous coding agent: inspect -> plan -> edit -> test -> review; never invent test output.",
    ),
    RoutingMode.MATHEMATICS: ModeExecutionProfile(
        primary_model="deepseek-ai/DeepSeek-V4.1-Flash-1214",
        fallback_models=["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-R1-0528"],
        temperature=0.05,
        max_tokens=3072,
        intended_tools=["sympy_solver", "equation_verifier", "notebook_exporter"],
        specialist_prefix="Deterministic math laboratory: delegate symbolic/numeric checks to SymPy/NumPy verifiers.",
    ),
    RoutingMode.PHYSICS: ModeExecutionProfile(
        primary_model="Qwen/Qwen4-35B-A3B",
        fallback_models=["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1-0528"],
        temperature=0.08,
        max_tokens=3072,
        intended_tools=["dimensional_checker", "rk4_integrator", "aero_hover"],
        specialist_prefix="Computational physics engine: enforce 7D SI unit consistency & report validity limits.",
    ),
    RoutingMode.ROBOTICS_LAB: ModeExecutionProfile(
        primary_model="Qwen/Qwen4-35B-A3B",
        fallback_models=["deepseek-ai/DeepSeek-V4.1-Flash-1214", "google/gemma-4-26B-A4B-it"],
        temperature=0.12,
        max_tokens=4096,
        intended_tools=["ekf_precision_landing", "urdf_inertia_validator", "ned_enu_bridge", "pid_mpc_analyzer"],
        specialist_prefix="SARISA Robotics Lab engineer: enforce REP-103 NED<->ENU isolation, positive-definite inertia, EKF Joseph covariance & locked physical actuation.",
    ),
    RoutingMode.EXPERT: ModeExecutionProfile(
        primary_model="moonshotai/Kimi-K3.1-Pro",
        fallback_models=["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
        temperature=0.15,
        max_tokens=4096,
        intended_tools=["research_search", "sympy_solver", "ekf_precision_landing", "sandbox_test_runner"],
        specialist_prefix="Expert frontier escalation mode (restricted license & higher cost when explicitly authorized).",
    ),
    RoutingMode.LOCAL_PRIVATE: ModeExecutionProfile(
        primary_model="Qwen3.5-4B-q4f16_1-MLC",
        fallback_models=["Qwen2.5-3B-Instruct-q4f16_1-MLC", "SmolLM2-360M-Instruct-q4f32_1-MLC"],
        temperature=0.2,
        max_tokens=1024,
        intended_tools=["hybrid_rag_search", "local_webgpu"],
        specialist_prefix="100% client-private offline mode: external network providers disabled.",
    ),
}


class SarisaRouter:
    """Routes prompts across all 11 Sarisa Core modes with execution profiles, budget checks & model pinning."""

    def __init__(self, settings: SarisaSettings | None = None) -> None:
        self.settings = settings or get_settings()

    def classify_prompt(self, prompt: str) -> tuple[RoutingMode, float, str]:
        p = prompt.lower()
        if any(k in p for k in ["ekf", "kalman", "ros2", "ros 2", "urdf", "px4", "ardupilot", "mavlink", "slam", "nav2", "drone", "manipulator", "jacobian", "gazebo", "sitl", "inertia"]):
            return RoutingMode.ROBOTICS_LAB, 0.85, "Detected robotics/autonomous systems intent."
        if any(k in p for k in ["derive", "integral", "differential equation", "eigenvalue", "matrix", "sympy", "laplace", "taylor", "ode", "dsolve"]):
            return RoutingMode.MATHEMATICS, 0.8, "Detected symbolic/numerical mathematics intent."
        if any(k in p for k in ["kinematics", "orbital", "thermodynamics", "aerodynamic", "reynolds", "lift", "drag", "lagrangian", "unit check", "dimensional"]):
            return RoutingMode.PHYSICS, 0.78, "Detected physics/units modeling intent."
        if any(k in p for k in ["arxiv", "paper", "citation", "literature review", "doi", "benchmark", "state of the art", "survey", "contradiction"]):
            return RoutingMode.DEEP_RESEARCH, 0.82, "Detected scientific literature & synthesis intent."
        if any(k in p for k in ["refactor", "pytest", "unit test", "diff", "bug", "compile", "cmake", "dockerfile", "typescript", "python node", "commit", "pull request"]):
            return RoutingMode.CODE_AGENT, 0.75, "Detected autonomous coding workspace intent."
        if len(p) > 220 or any(k in p for k in ["compare", "architecture", "tradeoff", "prove", "analyze"]):
            return RoutingMode.THINK, 0.65, "Detected multi-step analytical prompt."
        return RoutingMode.FAST, 0.25, "Compact direct prompt suited for fast low-cost tier."

    def route(
        self,
        prompt: str,
        mode: RoutingMode = RoutingMode.AUTO,
        pinned_model: str | None = None,
        allow_restricted: bool = False,
    ) -> RoutingDecision:
        warnings: list[str] = []

        if pinned_model and pinned_model in MODEL_REGISTRY:
            spec = MODEL_REGISTRY[pinned_model]
            pinned_resolved: RoutingMode = RoutingMode.THINK if mode == RoutingMode.AUTO else mode
            profile = MODE_PROFILES.get(pinned_resolved, MODE_PROFILES[RoutingMode.THINK])
            if spec.optional_escalation_only and not allow_restricted:
                warnings.append(
                    f"Pinned model {spec.model_id} uses restricted license ({spec.license_name}) & higher cost; set allow_restricted=true to unlock."
                )
            fallbacks = [m for m in profile.fallback_models if m != pinned_model]
            return RoutingDecision(
                requested_mode=mode,
                resolved_mode=pinned_resolved,
                primary_model=pinned_model,
                fallback_models=fallbacks,
                temperature=profile.temperature,
                max_tokens=profile.max_tokens,
                intended_tools=profile.intended_tools,
                specialist_prefix=profile.specialist_prefix,
                pinned=True,
                complexity_score=0.5,
                estimated_cost_tier="Restricted/Escalation" if spec.optional_escalation_only else "Low-Cost Open-Weight",
                allow_restricted=allow_restricted,
                rationale=f"User-pinned model `{pinned_model}`.",
                warnings=warnings,
            )

        resolved_mode: RoutingMode
        if mode == RoutingMode.AUTO:
            resolved_mode, complexity, rationale = self.classify_prompt(prompt)
        else:
            resolved_mode = mode
            complexity = 0.9 if mode in (RoutingMode.DEEP_THINK, RoutingMode.EXPERT, RoutingMode.DEEP_RESEARCH) else 0.7
            rationale = f"Explicit user selection: `{mode.value}`."

        profile = MODE_PROFILES[resolved_mode]
        primary = profile.primary_model
        fallbacks = list(profile.fallback_models)

        if resolved_mode == RoutingMode.EXPERT and (self.settings.low_cost_mode and not allow_restricted):
            warnings.append(
                "Low-Cost Mode prevented automatic routing to restricted Kimi K3.1 Pro; using permissive Apache 2.0 Qwen4-35B-A3B instead."
            )
            primary = "Qwen/Qwen4-35B-A3B"
            fallbacks = ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1-0528"]

        spec = MODEL_REGISTRY[primary]
        cost_tier = (
            "Zero ($0)"
            if spec.is_local_webgpu
            else ("Restricted ($0.30/$8.00)" if spec.optional_escalation_only else "Ultra-Low-Cost Open-Weight")
        )

        return RoutingDecision(
            requested_mode=mode,
            resolved_mode=resolved_mode,
            primary_model=primary,
            fallback_models=fallbacks,
            temperature=profile.temperature,
            max_tokens=profile.max_tokens,
            intended_tools=profile.intended_tools,
            specialist_prefix=profile.specialist_prefix,
            pinned=False,
            complexity_score=complexity,
            estimated_cost_tier=cost_tier,
            allow_restricted=allow_restricted,
            rationale=rationale,
            warnings=warnings,
        )
