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
        input_usd_per_1m=0.0455,
        output_usd_per_1m=0.221,
        cached_input_usd_per_1m=0.015,
        supports_tools=True,
        supports_vision=True,
        supports_video=True,
        self_hostable=True,
        notes="Verified Dec 2026 OpenRouter catalog: multimodal text+image+video fast router model.",
    ),
    "google/gemma-4-31b-it": ModelSpec(
        model_id="google/gemma-4-31b-it",
        provider_model_id="google/gemma-4-31b-it",
        provider="openrouter",
        display_name="Gemma 4 31B Instruct",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=262_144,
        active_params="31B",
        total_params="31B Dense",
        input_usd_per_1m=0.059,
        output_usd_per_1m=0.098,
        supports_tools=True,
        supports_vision=True,
        supports_video=True,
        self_hostable=True,
        notes="Dense Apache 2.0 multimodal model verified at $0.059/$0.098 per 1M.",
    ),
    "deepseek-ai/DeepSeek-V4.1-Flash-1214": ModelSpec(
        model_id="deepseek-ai/DeepSeek-V4.1-Flash-1214",
        provider_model_id="deepseek/deepseek-v4.1-flash-1214",
        provider="openrouter",
        display_name="DeepSeek V4.1 Flash 1214",
        license_name="MIT",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=1_048_576,
        active_params="Sparse MoE",
        total_params="V4.1 Flash",
        input_usd_per_1m=0.15,
        output_usd_per_1m=0.60,
        cached_input_usd_per_1m=0.003,
        supports_tools=True,
        supports_vision=True,
        supports_video=False,
        self_hostable=True,
        notes="1M-context MIT coding agent, vision & structured reasoning model ($0.15/$0.60 per 1M).",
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
        input_usd_per_1m=0.02,
        output_usd_per_1m=0.15,
        cached_input_usd_per_1m=0.005,
        supports_tools=True,
        supports_vision=True,
        supports_video=True,
        self_hostable=True,
        notes="Verified Dec 2026 1M-context multimodal Apache 2.0 flagship for Deep Research, Physics & Robotics Lab ($0.02/$0.15 per 1M).",
    ),
    "moonshotai/Kimi-K3.1-Pro": ModelSpec(
        model_id="moonshotai/Kimi-K3.1-Pro",
        provider_model_id="moonshotai/kimi-k3.1-pro",
        provider="openrouter",
        display_name="Kimi K3.1 Pro (Restricted)",
        license_name="Kimi K3.1 Pro License",
        license_class=LicenseClass.RESTRICTED_CUSTOM,
        context_window=1_048_576,
        active_params="104B",
        total_params="2.8T MoE",
        input_usd_per_1m=0.30,
        output_usd_per_1m=8.00,
        cached_input_usd_per_1m=0.10,
        supports_tools=True,
        supports_vision=True,
        supports_video=True,
        self_hostable=False,
        optional_escalation_only=True,
        notes="Optional heavy reasoning escalation model (1M context). Custom license & higher output pricing ($0.30/$8.00).",
        warnings=[
            "Restricted custom license (not unrestricted OSI open-source).",
            "Higher output cost ($8.00/M output) — disabled in Low-Cost auto mode.",
        ],
    ),
    "deepseek-ai/DeepSeek-R1-0528": ModelSpec(
        model_id="deepseek-ai/DeepSeek-R1-0528",
        provider_model_id="deepseek/deepseek-r1-0528",
        provider="openrouter",
        display_name="DeepSeek R1 0528",
        license_name="MIT",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=163_840,
        active_params="37B",
        total_params="671B MoE",
        input_usd_per_1m=0.50,
        output_usd_per_1m=2.15,
        supports_tools=True,
        supports_vision=False,
        self_hostable=True,
        notes="Verified MIT reasoning fallback ($0.50/$2.15 per 1M).",
    ),
    "Qwen/Qwen2.5-Coder-32B-Instruct": ModelSpec(
        model_id="Qwen/Qwen2.5-Coder-32B-Instruct",
        provider_model_id="qwen/qwen-2.5-coder-32b-instruct",
        provider="openrouter",
        display_name="Qwen 2.5 Coder 32B Instruct",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=32_768,
        active_params="32B",
        total_params="32B",
        input_usd_per_1m=0.66,
        output_usd_per_1m=1.00,
        supports_tools=False,
        self_hostable=True,
        notes="Apache 2.0 code synthesis fallback (OpenRouter live $0.66/$1.00 per 1M, 32K ctx, no tool calling).",
    ),
    "llama-3.3-70b-versatile": ModelSpec(
        model_id="llama-3.3-70b-versatile",
        provider_model_id="llama-3.3-70b-versatile",
        provider="groq",
        display_name="Llama 3.3 70B Versatile (Groq)",
        license_name="Llama 3.3 Community",
        license_class=LicenseClass.COMMUNITY_OPEN_WEIGHT,
        context_window=131_072,
        active_params="70B",
        total_params="70B",
        input_usd_per_1m=0.59,
        output_usd_per_1m=0.79,
        supports_tools=True,
        self_hostable=True,
        notes="Low-latency LPU inference fallback on Groq.",
    ),
    "Qwen3.5-4B-q4f16_1-MLC": ModelSpec(
        model_id="Qwen3.5-4B-q4f16_1-MLC",
        provider_model_id="Qwen3.5-4B-q4f16_1-MLC",
        provider="webgpu",
        display_name="WebGPU Qwen 3.5 4B",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=32_768,
        active_params="4B",
        total_params="4B 4-bit WebGPU",
        input_usd_per_1m=0.0,
        output_usd_per_1m=0.0,
        supports_tools=True,
        is_local_webgpu=True,
        notes="Recommended laptop local WebGPU model (requires shader-f16).",
    ),
    "Qwen2.5-3B-Instruct-q4f16_1-MLC": ModelSpec(
        model_id="Qwen2.5-3B-Instruct-q4f16_1-MLC",
        provider_model_id="Qwen2.5-3B-Instruct-q4f16_1-MLC",
        provider="webgpu",
        display_name="WebGPU Qwen2.5 3B",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=32_768,
        active_params="3B",
        total_params="3B 4-bit WebGPU",
        input_usd_per_1m=0.0,
        output_usd_per_1m=0.0,
        supports_tools=True,
        is_local_webgpu=True,
        notes="Zero-cost client-private WebGPU execution inside modern Chromium/Edge browsers.",
    ),
    "SmolLM2-360M-Instruct-q4f32_1-MLC": ModelSpec(
        model_id="SmolLM2-360M-Instruct-q4f32_1-MLC",
        provider_model_id="SmolLM2-360M-Instruct-q4f32_1-MLC",
        provider="webgpu",
        display_name="WebGPU SmolLM2 360M (q4f32 Compatibility)",
        license_name="Apache 2.0",
        license_class=LicenseClass.PERMISSIVE_OPEN_WEIGHT,
        context_window=8_192,
        active_params="360M",
        total_params="360M 4-bit f32",
        input_usd_per_1m=0.0,
        output_usd_per_1m=0.0,
        supports_tools=False,
        is_local_webgpu=True,
        notes="Fallback WebGPU model for adapters without shader-f16 support.",
    ),
}


def get_model_spec(model_id: str) -> ModelSpec | None:
    return MODEL_REGISTRY.get(model_id)


def list_models(include_restricted: bool = True) -> list[ModelSpec]:
    items = list(MODEL_REGISTRY.values())
    if not include_restricted:
        return [m for m in items if m.license_class != LicenseClass.RESTRICTED_CUSTOM]
    return items
