from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx
from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.model_gateway.registry import MODEL_REGISTRY, ModelSpec
from sarisa.observability.ledger import UsageLedger, get_usage_ledger


class GatewayMessage(BaseModel):
    role: str
    content: str


class GatewayRequest(BaseModel):
    messages: list[GatewayMessage]
    preferred_model: str = "google/gemma-4-26B-A4B-it"
    fallback_models: list[str] = Field(
        default_factory=lambda: [
            "deepseek-ai/DeepSeek-V4.1-Flash-1214",
            "Qwen/Qwen4-35B-A3B",
        ]
    )
    temperature: float = 0.2
    max_tokens: int = 2048
    use_prompt_cache: bool = True
    allow_restricted_models: bool = False
    timeout_sec: float = 35.0
    max_retries: int = 1


class GatewayResponse(BaseModel):
    content: str
    model_used: str
    provider_used: str
    fallback_chain_tried: list[str]
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cached_tokens: int = 0
    estimated_cost_usd: float = 0.0
    estimated_cost_inr: float = 0.0
    latency_ms: float = 0.0
    offline_fallback: bool = False
    warnings: list[str] = Field(default_factory=list)


class ModelGateway:
    """OpenAI-compatible / LiteLLM-ready multi-provider dispatcher with retry, fallback & budget checks."""

    def __init__(
        self,
        settings: SarisaSettings | None = None,
        ledger: UsageLedger | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.ledger = ledger or get_usage_ledger()

    def estimate_cost(
        self,
        spec: ModelSpec,
        prompt_tokens: int,
        completion_tokens: int,
        cached_tokens: int = 0,
    ) -> tuple[float, float]:
        uncached_prompt = max(0, prompt_tokens - cached_tokens)
        cached_rate = (
            spec.cached_input_usd_per_1m
            if spec.cached_input_usd_per_1m is not None
            else spec.input_usd_per_1m
        )
        usd = (
            (uncached_prompt / 1_000_000.0) * spec.input_usd_per_1m
            + (cached_tokens / 1_000_000.0) * cached_rate
            + (completion_tokens / 1_000_000.0) * spec.output_usd_per_1m
        )
        inr = usd * self.settings.usd_inr_rate
        return round(usd, 6), round(inr, 4)

    def _resolve_endpoint(self, spec: ModelSpec) -> tuple[str, str, str] | None:
        if self.settings.openai_compat_base_url:
            base = self.settings.openai_compat_base_url.rstrip("/")
            if not base.endswith("/v1"):
                base = f"{base}/v1"
            key = self.settings.openai_compat_api_key or "local-key"
            return base, key, self.settings.openai_compat_model or spec.model_id

        if self.settings.openrouter_api_key:
            return (
                "https://openrouter.ai/api/v1",
                self.settings.openrouter_api_key,
                spec.provider_model_id,
            )

        if self.settings.hf_token and not spec.optional_escalation_only:
            return (
                "https://router.huggingface.co/v1",
                self.settings.hf_token,
                spec.model_id,
            )

        if self.settings.groq_api_key:
            return (
                "https://api.groq.com/openai/v1",
                self.settings.groq_api_key,
                "llama-3.3-70b-versatile",
            )

        return None

    async def complete(self, req: GatewayRequest) -> GatewayResponse:
        budget_ok, budget_reason = self.ledger.check_budget(self.settings)
        candidates = [req.preferred_model, *[m for m in req.fallback_models if m != req.preferred_model]]
        warnings: list[str] = []
        tried: list[str] = []

        if not budget_ok:
            warnings.append(budget_reason)
            return GatewayResponse(
                content=(
                    f"Budget guardrail active: {budget_reason}. "
                    "Switched to deterministic offline engines & local WebGPU execution."
                ),
                model_used="deterministic-offline",
                provider_used="local-deterministic",
                fallback_chain_tried=[],
                offline_fallback=True,
                warnings=warnings,
            )

        for model_id in candidates:
            spec = MODEL_REGISTRY.get(model_id)
            if not spec:
                warnings.append(f"Unknown model `{model_id}` skipped.")
                continue

            if spec.optional_escalation_only and not req.allow_restricted_models:
                warnings.append(
                    f"Skipped restricted/high-cost model `{spec.model_id}` ({spec.license_name})."
                )
                continue

            if spec.is_local_webgpu:
                tried.append(spec.model_id)
                warnings.append("WebGPU model executes client-side in browser.")
                continue

            endpoint = self._resolve_endpoint(spec)
            if not endpoint:
                tried.append(spec.model_id)
                continue

            base_url, api_key, target_model = endpoint
            tried.append(spec.model_id)

            for attempt in range(req.max_retries + 1):
                t0 = time.perf_counter()
                try:
                    payload: dict[str, Any] = {
                        "model": target_model,
                        "messages": [m.model_dump() for m in req.messages],
                        "temperature": req.temperature,
                        "max_tokens": req.max_tokens,
                    }
                    headers = {
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    }
                    async with httpx.AsyncClient(timeout=req.timeout_sec) as client:
                        resp = await client.post(
                            f"{base_url}/chat/completions",
                            headers=headers,
                            json=payload,
                        )
                    resp.raise_for_status()
                    data = resp.json()
                    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                    choice_msg = data.get("choices", [{}])[0].get("message", {})
                    text = str(choice_msg.get("content", "")).strip()
                    usage = data.get("usage", {})
                    p_tok = int(usage.get("prompt_tokens", 0))
                    c_tok = int(usage.get("completion_tokens", 0))
                    cached_tok = int(
                        usage.get("prompt_tokens_details", {}).get("cached_tokens", 0)
                        or usage.get("cached_tokens", 0)
                    )
                    cost_usd, cost_inr = self.estimate_cost(spec, p_tok, c_tok, cached_tok)
                    self.ledger.record_usage(
                        model_id=spec.model_id,
                        provider=base_url,
                        prompt_tokens=p_tok,
                        completion_tokens=c_tok,
                        cached_tokens=cached_tok,
                        cost_usd=cost_usd,
                        cost_inr=cost_inr,
                        latency_ms=latency_ms,
                    )
                    return GatewayResponse(
                        content=text,
                        model_used=spec.model_id,
                        provider_used=base_url,
                        fallback_chain_tried=tried,
                        prompt_tokens=p_tok,
                        completion_tokens=c_tok,
                        cached_tokens=cached_tok,
                        estimated_cost_usd=cost_usd,
                        estimated_cost_inr=cost_inr,
                        latency_ms=latency_ms,
                        offline_fallback=False,
                        warnings=warnings + spec.warnings,
                    )
                except Exception as exc:
                    if attempt < req.max_retries:
                        await asyncio.sleep(0.25 * (attempt + 1))
                        continue
                    warnings.append(f"{spec.model_id} failed ({type(exc).__name__}); falling back.")

        return GatewayResponse(
            content=(
                "No live external LLM API key configured or reachable. "
                "Using deterministic SarisaGPT verification/synthesis engines."
            ),
            model_used="deterministic-offline",
            provider_used="local-deterministic",
            fallback_chain_tried=tried,
            offline_fallback=True,
            warnings=warnings,
        )
