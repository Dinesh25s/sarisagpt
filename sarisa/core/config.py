from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class SarisaSettings(BaseSettings):
    """Centralized configuration for SarisaGPT Python backend & laboratory modules."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    app_name: str = "SarisaGPT Research Laboratory API"
    version: str = "2.0.0"
    workspace_root: Path = Field(default_factory=lambda: Path.cwd())

    # Database & Redis
    database_url: str = Field(
        default="sqlite:///./sarisagpt_lab.db",
        alias="DATABASE_URL",
    )
    redis_url: str | None = Field(default=None, alias="REDIS_URL")

    # Inference providers
    openrouter_api_key: str | None = Field(default=None, alias="OPENROUTER_API_KEY")
    hf_token: str | None = Field(default=None, alias="HF_TOKEN")
    groq_api_key: str | None = Field(default=None, alias="GROQ_API_KEY")
    openai_compat_base_url: str | None = Field(default=None, alias="OPENAI_COMPAT_BASE_URL")
    openai_compat_api_key: str | None = Field(default=None, alias="OPENAI_COMPAT_API_KEY")
    openai_compat_model: str | None = Field(default=None, alias="OPENAI_COMPAT_MODEL")

    # Cost & budget controls (INR / USD)
    usd_inr_rate: float = Field(default=85.0, alias="SARISA_USD_INR_RATE")
    daily_budget_inr: float = Field(default=150.0, alias="SARISA_DAILY_BUDGET_INR")
    monthly_budget_inr: float = Field(default=3500.0, alias="SARISA_MONTHLY_BUDGET_INR")
    max_cost_per_request_usd: float = Field(default=0.10, alias="SARISA_MAX_COST_PER_REQUEST_USD")
    enable_prompt_cache: bool = Field(default=True, alias="SARISA_ENABLE_PROMPT_CACHE")
    low_cost_mode: bool = Field(default=True, alias="SARISA_LOW_COST_MODE")

    # Security & physical safety guardrails (locked by default)
    require_human_actuation_approval: bool = Field(
        default=True,
        alias="REQUIRE_HUMAN_ACTUATION_APPROVAL",
    )
    allow_physical_hardware_control: bool = Field(
        default=False,
        alias="ALLOW_PHYSICAL_HARDWARE_CONTROL",
    )
    code_sandbox_timeout_sec: int = Field(default=15, alias="SARISA_CODE_SANDBOX_TIMEOUT_SEC")
    upload_max_mb: int = Field(default=25, alias="SARISA_UPLOAD_MAX_MB")
    cors_allowed_origins: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000",
        alias="SARISA_CORS_ORIGINS",
    )
    internal_api_key: str | None = Field(default=None, alias="SARISA_INTERNAL_API_KEY")
    rate_limit_rpm: int = Field(default=120, alias="SARISA_RATE_LIMIT_RPM")

    # Research connectors
    research_contact_email: str = Field(
        default="research@sarisarobotics.example",
        alias="RESEARCH_CONTACT_EMAIL",
    )


@lru_cache
def get_settings() -> SarisaSettings:
    return SarisaSettings()
