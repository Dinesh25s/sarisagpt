"""Async worker job functions for simulations and benchmarks."""

from sarisa.simulation.ekf_precision_landing import (
    EkfLandingConfig,
    EkfSimulationResult,
    run_ekf_precision_landing,
)


def execute_ekf_worker_job(config_data: dict[str, object] | None = None) -> EkfSimulationResult:
    cfg = EkfLandingConfig.model_validate(config_data or {})
    return run_ekf_precision_landing(cfg)
