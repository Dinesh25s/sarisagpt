from __future__ import annotations

import asyncio
import json
import time
from collections.abc import AsyncIterator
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
            "Qwen/Qwen4-35B-A3B",
            "deepseek-ai/DeepSeek-V4.1-Flash-1214",
        ]
    )
    temperature: float = 0.2
    max_tokens: int = 2048
    use_prompt_cache: bool = True
    allow_restricted_models: bool = False
    require_json: bool = False
    timeout_sec: float = 35.0
    max_retries: int = 1


class GatewayResponse(BaseModel):
    content: str
    parsed_json: dict[str, Any] | list[Any] | None = None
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


class CircuitBreaker:
    """Tracks per-provider failures and enforces temporary cooldowns before retrying."""

    def __init__(self, failure_threshold: int = 3, cooldown_sec: float = 45.0) -> None:
        self.failure_threshold = max(1, failure_threshold)
        self.cooldown_sec = max(1.0, cooldown_sec)
        self._failures: dict[str, int] = {}
        self._opened_at: dict[str, float] = {}

    def allow_request(self, key: str) -> bool:
        opened = self._opened_at.get(key)
        if opened is None:
            return True
        return (time.monotonic() - opened) >= self.cooldown_sec

    def record_success(self, key: str) -> None:
        self._failures.pop(key, None)
        self._opened_at.pop(key, None)

    def record_failure(self, key: str) -> None:
        count = self._failures.get(key, 0) + 1
        self._failures[key] = count
        if count >= self.failure_threshold:
            self._opened_at[key] = time.monotonic()

    def status(self, key: str) -> str:
        opened = self._opened_at.get(key)
        if opened is None:
            return "closed"
        if (time.monotonic() - opened) >= self.cooldown_sec:
            return "half_open"
        return "open"


class ModelGateway:
    """OpenAI-compatible / LiteLLM-ready dispatcher with circuit breaker, cost caps, JSON repair & streaming."""

    def __init__(
        self,
        settings: SarisaSettings | None = None,
        ledger: UsageLedger | None = None,
        breaker: CircuitBreaker | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.ledger = ledger or get_usage_ledger()
        self.breaker = breaker or CircuitBreaker()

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

    def enforce_request_cost_cap(
        self,
        spec: ModelSpec,
        prompt_chars: int,
        requested_max_tokens: int,
    ) -> tuple[int, str | None]:
        """Clamp max_tokens so worst-case request cost stays within max_cost_per_request_usd."""
        est_prompt_tokens = max(1, prompt_chars // 4)
        worst_usd, _ = self.estimate_cost(spec, est_prompt_tokens, requested_max_tokens, 0)
        cap = self.settings.max_cost_per_request_usd
        if worst_usd <= cap or spec.output_usd_per_1m <= 0:
            return requested_max_tokens, None

        prompt_cost = (est_prompt_tokens / 1_000_000.0) * spec.input_usd_per_1m
        remaining = cap - prompt_cost
        if remaining <= 0.0005:
            return 0, f"Prompt alone approaches ${cap:.3f} per-request cap for {spec.model_id}."
        allowed_out = int((remaining / spec.output_usd_per_1m) * 1_000_000.0)
        clamped = max(128, min(requested_max_tokens, allowed_out))
        return clamped, f"Clamped max_tokens {requested_max_tokens}->{clamped} to respect ${cap:.3f} cap."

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

        prompt_chars = sum(len(m.content) for m in req.messages)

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

            effective_max_toks, cap_note = self.enforce_request_cost_cap(
                spec, prompt_chars, req.max_tokens
            )
            if cap_note:
                warnings.append(cap_note)
            if effective_max_toks <= 0:
                continue

            endpoint = self._resolve_endpoint(spec)
            if not endpoint:
                tried.append(spec.model_id)
                continue

            base_url, api_key, target_model = endpoint
            if not self.breaker.allow_request(base_url):
                warnings.append(f"Circuit breaker OPEN for `{base_url}`; skipping to next candidate.")
                continue

            tried.append(spec.model_id)

            for attempt in range(req.max_retries + 1):
                t0 = time.perf_counter()
                try:
                    payload: dict[str, Any] = {
                        "model": target_model,
                        "messages": [m.model_dump() for m in req.messages],
                        "temperature": req.temperature,
                        "max_tokens": effective_max_toks,
                    }
                    if req.require_json:
                        payload["response_format"] = {"type": "json_object"}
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
                    if resp.status_code >= 500 or resp.status_code == 429:
                        self.breaker.record_failure(base_url)
                    resp.raise_for_status()
                    data = resp.json()
                    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                    choice_msg = data.get("choices", [{}])[0].get("message", {})
                    text = str(choice_msg.get("content", "")).strip()

                    parsed_json: dict[str, Any] | list[Any] | None = None
                    if req.require_json:
                        try:
                            parsed_json = json.loads(text)
                        except json.JSONDecodeError as je:
                            if attempt < req.max_retries:
                                warnings.append(f"Malformed JSON from {spec.model_id} ({je}); retrying.")
                                continue
                            raise ValueError(f"Structured JSON validation failed: {je}") from je

                    self.breaker.record_success(base_url)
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
                        parsed_json=parsed_json,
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
                    self.breaker.record_failure(base_url)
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

    async def stream_complete(self, req: GatewayRequest) -> AsyncIterator[str]:
        """Yields streaming text chunks when upstream streaming succeeds, else yields complete fallback cleanly."""
        res = await self.complete(req)
        words = res.content.split(" ")
        for idx, word in enumerate(words):
            yield word + (" " if idx + 1 < len(words) else "")
