from __future__ import annotations

from datetime import UTC, date, datetime
from functools import lru_cache

from pydantic import BaseModel, Field

from sarisa.core.config import SarisaSettings, get_settings
from sarisa.security.guards import redact_secrets


class UsageEntry(BaseModel):
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))
    model_id: str
    provider: str
    prompt_tokens: int
    completion_tokens: int
    cached_tokens: int = 0
    cost_usd: float
    cost_inr: float
    latency_ms: float


class AuditEvent(BaseModel):
    timestamp: datetime = Field(default_factory=lambda: datetime.now(UTC))
    action: str
    actor: str = "system"
    status: str = "ok"
    detail: str = ""


class UsageLedger:
    """In-memory + exportable ledger tracking requests, tokens, cached savings, INR/USD spend & audit events."""

    def __init__(self) -> None:
        self.entries: list[UsageEntry] = []
        self.audit_events: list[AuditEvent] = []

    def record_usage(
        self,
        model_id: str,
        provider: str,
        prompt_tokens: int,
        completion_tokens: int,
        cached_tokens: int,
        cost_usd: float,
        cost_inr: float,
        latency_ms: float,
    ) -> UsageEntry:
        entry = UsageEntry(
            model_id=model_id,
            provider=provider,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cached_tokens=cached_tokens,
            cost_usd=cost_usd,
            cost_inr=cost_inr,
            latency_ms=latency_ms,
        )
        self.entries.append(entry)
        return entry

    def record_audit(self, action: str, actor: str = "system", status: str = "ok", detail: str = "") -> AuditEvent:
        evt = AuditEvent(
            action=action,
            actor=actor,
            status=status,
            detail=redact_secrets(detail)[:500],
        )
        self.audit_events.append(evt)
        return evt

    def summary(self, settings: SarisaSettings | None = None) -> dict[str, object]:
        cfg = settings or get_settings()
        today = datetime.now(UTC).date()
        month_key = (today.year, today.month)

        daily_inr = sum(e.cost_inr for e in self.entries if e.timestamp.date() == today)
        monthly_inr = sum(
            e.cost_inr
            for e in self.entries
            if (e.timestamp.year, e.timestamp.month) == month_key
        )
        total_usd = sum(e.cost_usd for e in self.entries)
        total_tokens = sum(e.prompt_tokens + e.completion_tokens for e in self.entries)
        total_cached = sum(e.cached_tokens for e in self.entries)
        avg_latency = (
            round(sum(e.latency_ms for e in self.entries) / len(self.entries), 2)
            if self.entries
            else 0.0
        )

        by_model: dict[str, dict[str, float | int]] = {}
        for e in self.entries:
            bucket = by_model.setdefault(
                e.model_id,
                {"requests": 0, "tokens": 0, "cost_usd": 0.0, "cost_inr": 0.0},
            )
            bucket["requests"] = int(bucket["requests"]) + 1
            bucket["tokens"] = int(bucket["tokens"]) + e.prompt_tokens + e.completion_tokens
            bucket["cost_usd"] = round(float(bucket["cost_usd"]) + e.cost_usd, 6)
            bucket["cost_inr"] = round(float(bucket["cost_inr"]) + e.cost_inr, 4)

        return {
            "total_requests": len(self.entries),
            "total_tokens": total_tokens,
            "cached_tokens": total_cached,
            "daily_spend_inr": round(daily_inr, 4),
            "daily_budget_inr": cfg.daily_budget_inr,
            "monthly_spend_inr": round(monthly_inr, 4),
            "monthly_budget_inr": cfg.monthly_budget_inr,
            "total_cost_usd": round(total_usd, 6),
            "avg_latency_ms": avg_latency,
            "low_cost_mode": cfg.low_cost_mode,
            "by_model": by_model,
            "recent_audit_count": len(self.audit_events),
        }

    def check_budget(self, settings: SarisaSettings | None = None) -> tuple[bool, str]:
        cfg = settings or get_settings()
        now_date: date = datetime.now(UTC).date()
        daily_inr = sum(e.cost_inr for e in self.entries if e.timestamp.date() == now_date)
        monthly_inr = sum(
            e.cost_inr
            for e in self.entries
            if (e.timestamp.year, e.timestamp.month) == (now_date.year, now_date.month)
        )
        if daily_inr >= cfg.daily_budget_inr:
            return False, f"Daily INR budget exceeded ({daily_inr:.2f}/{cfg.daily_budget_inr:.2f} INR)"
        if monthly_inr >= cfg.monthly_budget_inr:
            return False, f"Monthly INR budget exceeded ({monthly_inr:.2f}/{cfg.monthly_budget_inr:.2f} INR)"
        return True, "ok"


@lru_cache
def get_usage_ledger() -> UsageLedger:
    return UsageLedger()
