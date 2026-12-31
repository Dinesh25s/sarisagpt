"""Async robotics simulation and benchmark task queue helpers."""

from __future__ import annotations

from sarisa.simulation.ekf_precision_landing import (
    EkfLandingConfig,
    EkfSimulationResult,
    run_ekf_precision_landing,
)


def run_precision_landing_job(params: dict[str, object] | None = None) -> EkfSimulationResult:
    cfg = EkfLandingConfig(**(params or {}))  # type: ignore[arg-type]
    return run_ekf_precision_landing(cfg)
