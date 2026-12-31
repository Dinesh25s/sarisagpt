# SarisaGPT Project Plan & Phased Roadmap

## Mission
Evolve SarisaGPT from a robotics chat copilot into a modular, verifiable, low-cost AI-native robotics and scientific research laboratory while maintaining compatibility with AWS Amplify deployment and browser WebGPU local execution.

## Execution Phases

| Phase | Scope | Primary Deliverables | Verification Gate |
|---|---|---|---|
| **Phase 0** | Architecture, Licensing Audit & Documentation | Python `.venv` setup, `pyproject.toml`, `requirements.txt`, Next.js Amplify tracing excludes, all 13 docs + ADRs | `ruff`, `mypy`, `tsc`, docs complete |
| **Phase 1** | Multi-Model Gateway, Sarisa Core Routing, Security & Cost Ledger | Verified model registry (`Qwen4-35B-A3B`, `DeepSeek-V4.1-Flash-1214`, `Gemma-4-26B-A4B-it`, optional `Kimi-K3.1-Pro`), 11 routing modes, fallback/retry, budget guardrails, Postgres/pgvector schema & Alembic | Gateway unit tests, routing mode tests, security sanitizer tests |
| **Phase 2** | Sarisa Research Engine & Upgraded Hybrid RAG | Real arXiv/OpenAlex/Crossref/Semantic Scholar connectors, BibTeX export, epistemic badges, collection/versioning RAG with SHA-256 dedup & injection defense | Research query & citation tests, RAG dedup & retrieval tests |
| **Phase 3** | Sarisa Code Workspace Agent | Scoped file tree explorer, diff builder, static/sandbox test runner, patch artifact export, path-traversal guardrails | Sandbox containment tests, diff & test runner checks |
| **Phase 4** | Sarisa Mathematics & Physics Engines | SymPy/NumPy/SciPy solver service + deterministic TS parity engines, dimensional unit analyzer, ODE/RK4 integrator, LaTeX & `.ipynb` export | Exact symbolic/numerical unit & tolerance tests |
| **Phase 5** | Sarisa Robotics, Sarisa Lab & Flagship EKF Demo | Drone precision landing EKF derivation, ROS 2 Python/C++ node + launch + Dockerfile generator, EKF vs Complementary behavioral sim, ArduPilot/PX4 SITL adapter & safety locks | EKF RMSE reduction & convergence tests, safety interlock tests |
| **Phase 6** | SarisaBench Evaluation Suite & Dataset Export | Executable benchmark suite across Math, Physics, Coding, Robotics, Research, Reasoning comparing baselines vs orchestration + opt-in SFT JSONL export | Real executed benchmark pass/fail verification (zero mock numbers) |
| **Phase 7** | 13-Section Laboratory UI, CI/CD, E2E Verification & Deployment | Complete multi-workspace Next.js UI, Docker Compose, GitHub Actions CI, AWS Amplify package check (< 512 MB), live browser verification, git push & Hub sync | `vitest`, `pytest`, `next build`, `amplify:package`, Playwright browser check |
