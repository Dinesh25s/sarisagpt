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


class RoutingDecision(BaseModel):
    requested_mode: RoutingMode
    resolved_mode: RoutingMode
    primary_model: str
    fallback_models: list[str]
    pinned: bool = False
    complexity_score: float = Field(ge=0.0, le=1.0)
    estimated_cost_tier: str
    allow_restricted: bool = False
    rationale: str
    warnings: list[str] = Field(default_factory=list)


MODE_DEFAULT_MODELS: dict[RoutingMode, tuple[str, list[str]]] = {
    RoutingMode.FAST: (
        "google/gemma-4-26B-A4B-it",
        ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "Qwen2.5-3B-Instruct-q4f16_1-MLC"],
    ),
    RoutingMode.THINK: (
        "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        ["Qwen/Qwen4-35B-A3B", "google/gemma-4-26B-A4B-it"],
    ),
    RoutingMode.DEEP_THINK: (
        "Qwen/Qwen4-35B-A3B",
        ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1"],
    ),
    RoutingMode.DEEP_RESEARCH: (
        "Qwen/Qwen4-35B-A3B",
        ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "moonshotai/Kimi-K3.1-Pro"],
    ),
    RoutingMode.CODE_AGENT: (
        "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        ["Qwen/Qwen4-35B-A3B", "google/gemma-4-26B-A4B-it"],
    ),
    RoutingMode.MATHEMATICS: (
        "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-R1"],
    ),
    RoutingMode.PHYSICS: (
        "Qwen/Qwen4-35B-A3B",
        ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1"],
    ),
    RoutingMode.ROBOTICS_LAB: (
        "Qwen/Qwen4-35B-A3B",
        ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "google/gemma-4-26B-A4B-it"],
    ),
    RoutingMode.EXPERT: (
        "moonshotai/Kimi-K3.1-Pro",
        ["Qwen/Qwen4-35B-A3B", "deepseek-ai/DeepSeek-V4.1-Flash-1214"],
    ),
    RoutingMode.LOCAL_PRIVATE: (
        "Qwen2.5-3B-Instruct-q4f16_1-MLC",
        [],
    ),
}


class SarisaRouter:
    """Routes prompts through Sarisa Core's 11 modes based on complexity, domain, budget & pinning."""

    def __init__(self, settings: SarisaSettings | None = None) -> None:
        self.settings = settings or get_settings()

    def classify_prompt(self, prompt: str) -> tuple[RoutingMode, float, str]:
        p = prompt.lower()
        if any(k in p for k in ["ekf", "kalman", "ros2", "ros 2", "urdf", "px4", "ardupilot", "mavlink", "slam", "nav2", "drone", "manipulator", "jacobian", "gazebo", "sitl"]):
            return RoutingMode.ROBOTICS_LAB, 0.85, "Detected robotics/autonomous systems intent."
        if any(k in p for k in ["derive", "integral", "differential equation", "eigenvalue", "matrix", "sympy", "laplace", "taylor", "jacobian matrix"]):
            return RoutingMode.MATHEMATICS, 0.8, "Detected symbolic/numerical mathematics intent."
        if any(k in p for k in ["kinematics", "orbital", "thermodynamics", "aerodynamic", "reynolds", "lift", "drag", "lagrangian", "unit check", "dimensional"]):
            return RoutingMode.PHYSICS, 0.78, "Detected physics/units modeling intent."
        if any(k in p for k in ["arxiv", "paper", "citation", "literature review", "doi", "benchmark", "state of the art", "survey"]):
            return RoutingMode.DEEP_RESEARCH, 0.82, "Detected scientific literature & synthesis intent."
        if any(k in p for k in ["refactor", "pytest", "unit test", "diff", "bug", "compile", "cmake", "dockerfile", "typescript", "python node"]):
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
            if spec.optional_escalation_only and not allow_restricted:
                warnings.append(
                    f"Pinned model {spec.model_id} uses restricted license ({spec.license_name}) & high cost; set allow_restricted=true to unlock."
                )
            fallbacks = [m for m in MODE_DEFAULT_MODELS.get(pinned_resolved, ("", []))[1] if m != pinned_model]
            return RoutingDecision(
                requested_mode=mode,
                resolved_mode=pinned_resolved,
                primary_model=pinned_model,
                fallback_models=fallbacks,
                pinned=True,
                complexity_score=0.5,
                estimated_cost_tier="Restricted/High" if spec.optional_escalation_only else "Standard/Low",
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

        primary, fallbacks = MODE_DEFAULT_MODELS[resolved_mode]

        if resolved_mode == RoutingMode.EXPERT and (self.settings.low_cost_mode and not allow_restricted):
            warnings.append(
                "Low-Cost Mode prevented automatic routing to restricted Kimi K3.1 Pro; using permissive Apache 2.0 Qwen4-35B-A3B instead."
            )
            primary = "Qwen/Qwen4-35B-A3B"
            fallbacks = ["deepseek-ai/DeepSeek-V4.1-Flash-1214", "deepseek-ai/DeepSeek-R1"]

        spec = MODEL_REGISTRY[primary]
        cost_tier = "Zero ($0)" if spec.is_local_webgpu else ("High ($3/$15)" if spec.optional_escalation_only else "Low-Cost Open-Weight")

        return RoutingDecision(
            requested_mode=mode,
            resolved_mode=resolved_mode,
            primary_model=primary,
            fallback_models=fallbacks,
            pinned=False,
            complexity_score=complexity,
            estimated_cost_tier=cost_tier,
            allow_restricted=allow_restricted,
            rationale=rationale,
            warnings=warnings,
        )
