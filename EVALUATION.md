# EVALUATION.md — SarisaBench Verification & Benchmarking Protocol

## Philosophy
SarisaGPT enforces a **strict zero-fabrication policy**:
- No illustrative tables pretending to show historical win-rates.
- Every metric displayed on `/benchmarks` (`SarisaBench`) is computed dynamically by executing verifiable test cases in `benchmarks/sarisabench/` or TypeScript deterministic parity harnesses.

## Benchmark Suite Structure (`benchmarks/sarisabench/`)
SarisaBench organizes verifiable tasks across 6 domains:
1. **Mathematics (`math`)**: Exact symbolic derivatives, integrals, eigenvalues, linear systems, numerical ODE tolerance checks.
2. **Physics (`physics`)**: SI dimensional consistency, kinematics, orbital/aerodynamic drag equations, rigid-body inertia conservation checks.
3. **Robotics (`robotics`)**: 2D/3D SE(2)/SE(3) transforms, planar 2-DOF/6-DOF forward/inverse kinematics residuals, PID damping/settling properties, EKF state convergence & RMSE reduction over raw noisy GPS/barometer.
4. **Coding (`coding`)**: Python & TypeScript unit correctness, AST syntax validity, path-sandbox safety tests.
5. **Research Integrity (`research`)**: Schema & citation completeness, DOI/arXiv format validation, zero-hallucination abstention checks, untrusted-context prompt-injection defense.
6. **Structured Reasoning (`reasoning`)**: Bounded workflow step transition, budget adherence, mode selection accuracy across all 11 routing modes.

## Experimental Comparisons Supported
SarisaBench records side-by-side runs comparing:
- **Baseline Direct Heuristic / Single Model Response** (unverified)
- **Sarisa Core Orchestrated Pipeline** (mode classification + tool routing + prompt cache)
- **Orchestrated + Deterministic Verification Loop** (SymPy/NumPy/unit/EKF/test verifier feedback)

## How to Run & Inspect Live Results
```bash
# Execute Python SarisaBench suite and print JSON report
.venv/bin/python -m benchmarks.sarisabench.runner --output benchmarks/sarisabench/latest_report.json

# Run pytest verification of benchmark harness
.venv/bin/pytest tests/python/test_sarisabench.py
```
Also runnable interactively from the **SarisaBench / Scientific Experiments** view via `POST /api/bench/run`, which returns actual pass counts, RMSE/residual deltas, execution latency, and token/cost telemetry from the executed run.
