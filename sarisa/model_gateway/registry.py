from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field


class LicenseClass(StrEnum):
    PERMISSIVE_OPEN_WEIGHT = "permissive_open_weight"
    COMMUNITY_OPEN_WEIGHT = "community_open_weight"
    RESTRICTED_CUSTOM = "restricted_custom"


class ModelSpec(BaseModel):
    model_id: str
    provider_model_id: str
    provider: str
    display_name: str
    license_name: str
    license_class: LicenseClass
    context_window: int
    active_params: str
    total_params: str
    input_usd_per_1m: float
    output_usd_per_1m: float
    cached_input_usd_per_1m: float | None = None
    supports_tools: bool = True
    supports_vision: bool = False
    supports_video: bool = False
    self_hostable: bool = True
    is_local_webgpu: bool = False
    optional_escalation_only: bool = False
    notes: str = ""
    warnings: list[str] = Field(default_factory=list)


MODEL_REGISTRY: dict[str, ModelSpec] = {
    "google/gemma-4-26B-A4B-it": ModelSpec(
        model_id="google/gemma-4-26B-A4B-it",
        provider_model_id="google/gemma-4-26b-a4b-it",
        provider="openrouter",
        display_name="Gemma 4 26B-A4B Instruct",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=262_144,
        active_params="4B",
        total_params="26B MoE",
        input_usd_per_1m=0.07,
        output_usd_per_1m=0.34,
        cached_input_usd_per_1m=0.018,
        supports_tools=True,
        supports_vision=True,
        supports_video=False,
        self_hostable=True,
        notes="Default fast/multimodal permissive open-weight router model.",
    ),
    "deepseek-ai/DeepSeek-V4.1-Flash-1214": ModelSpec(
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-1214",
        provider_model_id="deepseek/deepseek-v4.1-flash-1214",
        provider="openrouter",
        display_name="DeepSeek V4.1 Flash 1214",
        license_name="MIT",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=262_144,
        active_params="Sparse MoE",
        total_params="Flagship Flash",
        input_usd_per_1m=0.14,
        output_usd_per_1m=1.01,
        cached_input_usd_per_1m=0.003,
        supports_tools=True,
        supports_vision=False,
        supports_video=False,
        self_hostable=True,
        notes="Primary low-cost coding agent, structured reasoning & tool-calling model with aggressive KV-cache compression.",
    ),
    "Qwen/Qwen4-35B-A3B": ModelSpec(
        model_id="Qwen/Qwen4-35B-A3B",
        provider_model_id="qwen/qwen4-35b-a3b",
        provider="openrouter",
        display_name="Qwen4 35B-A3B",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=1_048_576,
        active_params="3B",
        total_params="35B MoE",
        input_usd_per_1m=0.15,
        output_usd_per_1m=0.60,
        cached_input_usd_per_1m=0.03,
        supports_tools=True,
        supports_vision=True,
        supports_video=True,
        self_hostable=True,
        notes="1M-context multimodal (text/image/video) primary model for Deep Research, Physics, and Robotics synthesis.",
    ),
    "moonshotai/Kimi-K3.1-Pro": ModelSpec(
        model_id="moonshotai/Kimi-K3.1-Pro",
        provider_model_id="moonshotai/kimi-k3.1-pro",
        provider="openrouter",
        display_name="Kimi K3.1 Pro (Restricted)",
        license_name="Kimi K3.1 Pro License",
        license_class=LicenseClass.RESTRICTED_CUSTOM,
        context_window=1_000_000,
        active_params="104B",
        total_params="2.8T MoE",
        input_usd_per_1m=3.00,
        output_usd_per_1m=15.00,
        cached_input_usd_per_1m=0.50,
        supports_tools=True,
        supports_vision=True,
        supports_video=False,
        self_hostable=False,
        optional_escalation_only=True,
        notes="Optional heavy reasoning escalation model. High API cost & custom commercial terms.",
        warnings=[
            "Restricted custom license (not unrestricted OSI open-source).",
            "High API cost ($3/M input, $15/M output) — disabled in Low-Cost auto mode.",
        ],
    ),
    "deepseek-ai/DeepSeek-R1": ModelSpec(
        model_id="deepseek-ai/DeepSeek-R1",
        provider_model_id="deepseek/deepseek-r1",
        provider="huggingface",
        display_name="DeepSeek R1",
        license_name="MIT",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=131_072,
        active_params="37B",
        total_params="671B MoE",
        input_usd_per_1m=0.55,
        output_usd_per_1m=2.19,
        supports_tools=True,
        supports_vision=False,
        self_hostable=True,
        notes="Secondary MIT reasoning fallback.",
    ),
    "Qwen2.5-3B-Instruct-q4f16_1-MLC": ModelSpec(
        model_id="Qwen2.5-3B-Instruct-q4f16_1-MLC",
        provider_model_id="Qwen2.5-3B-Instruct-q4f16_1-MLC",
        provider="webgpu",
        display_name="WebGPU Qwen2.5 3B (Browser Local)",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=32_768,
        active_params="3B",
        total_params="3B 4-bit",
        input_usd_per_1m=0.0,
        output_usd_per_1m=0.0,
        supports_tools=True,
        supports_vision=False,
        self_hostable=True,
        is_local_webgpu=True,
        notes="Zero-cost client-private WebGPU execution inside modern Chromium/Edge browsers.",
    ),
}


def get_model_spec(model_id: str) -> ModelSpec | None:
    return MODEL_REGISTRY.get(model_id)


def list_models(include_restricted: bool = True) -> list[ModelSpec]:
    items = list(MODEL_REGISTRY.values())
    if not include_restricted:
        return [m for m in items if m.license_class != LicenseClass.RESTRICTED_CUSTOM]
    return items
