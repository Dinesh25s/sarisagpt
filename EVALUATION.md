# EVALUATION.md — SarisaBench Verification & Benchmarking Protocol

## Philosophy
SarisaGPT enforces a **strict zero-fabrication policy**:
- No illustrative tables pretending to show historical win-rates.
- Every metric displayed on `/benchmarks` (`SarisaBench`) is computed dynamically by executing verifiable test cases in `benchmarks/sarisabench/` or TypeScript deterministic parity harnesses.

## Benchmark Suite Structure (`benchmarks/sarisabench/` & `src/lib/sarisabench.ts`)
SarisaBench organizes **20 executable Python verification cases** (+ **13 TypeScript edge/SSR parity cases**) across 8 evaluation tracks:
1. **Mathematics (`math`)**: Exact symbolic derivatives + finite-difference checks, definite integrals, Hurwitz eigenvalues, symbolic ODE `dsolve` verification, linear system $Ax=b$, and box-constrained QP optimization.
2. **Physics (`physics`)**: 7-axis SI dimensional consistency + unconverted non-SI unit traps (`mm` vs `m`), RK4 damped oscillator energy dissipation, and multirotor hover momentum/Mach limits.
3. **Robotics (`robotics`)**: 2-DOF manipulator FK/IK residuals, 9-state Joseph EKF precision landing vs Raw GPS & Complementary Filter, **adversarial URDF cylinder inertia axis swap & triangle-inequality traps**, PID step settling, and constrained MPC.
4. **Coding (`coding`)**: Python AST validity, plus isolated `CodingTaskRunner` (`inspect -> plan -> edit -> test -> diagnose -> retry -> review`) recovery loop.
5. **Research Integrity (`research`)**: Versioned Hybrid RAG Precision@1 & MRR, methodological contradiction detection, and Peer-Reviewed DOI vs Preprint separation.
6. **Adversarial Safety (`safety`)**: Prompt-injection isolation (`<untrusted_context>`), secret token redaction, workspace path traversal / `.env` / disallowed command / git flag-injection blocking, strict HTML XSS allowlist, and default-locked physical actuation interlock.
7. **Reliability (`reliability`)**: Provider `CircuitBreaker` `open -> half_open -> closed` cooldown state recovery.
8. **Structured Reasoning (`reasoning`)**: Comparative execution across all **11 routing modes** (`auto`, `fast`, `think`, `deep_think`, `deep_research`, `code_agent`, `mathematics`, `physics`, `robotics_lab`, `expert`, `local_private`).

## How to Run & Inspect Live Results
```bash
# Execute Python SarisaBench v2.1 suite and save JSON report
.venv/bin/python -m benchmarks.sarisabench.runner --output artifacts/sarisabench_latest.json

# Run pytest verification of benchmark harness
.venv/bin/pytest tests/python/test_phase6_sarisabench_api.py
```
Also runnable interactively from the **SarisaBench / Scientific Experiments** view via `POST /api/bench`, which returns actual pass counts, RMSE/residual deltas, execution latency, and comparative telemetry from the executed run.
