# Architecture Decision Record 001: Hybrid AWS Amplify SSR Frontend + Modular Python Laboratory Backend

## Status
Accepted (December 31, 2026)

## Context
SarisaGPT began as a Next.js 15.5.31 App Router application deployed to AWS Amplify Hosting (`.next`) and Amplify Gen 3 (`.amplify`, subject to a 512 MB compute bundle cap), plus client-side WebGPU (`@mlc-ai/web-llm`), OCR (`tesseract.js`, `pdfjs-dist`), Jarvis Voice (`kokoro-js`), and 3D telemetry (`three`).

The Master Development Plan introduces computationally demanding scientific workflows:
- Symbolic calculus & ODE/linear algebra solvers (`SymPy`, `NumPy`, `SciPy`)
- Asynchronous robotics EKF/UKF/PID/MPC simulations and Gazebo/ArduPilot/PX4 SITL adapter workflows
- PostgreSQL + `pgvector` + Redis persistence and hybrid RAG indexing
- Isolated Sarisa Code sandbox workspace tests (`pytest`, `ruff`, `mypy`, `g++`)
- Executable SarisaBench verification and benchmark runs

## Decision
We adopt a **dual-runtime hybrid architecture** while keeping the root repository cleanly structured:
1. **Frontend & Serverless Bridge (Next.js 15 App Router in `src/`):**
   - Remains deployable directly on AWS Amplify Hosting (`amplify.yml`) and Amplify Gen 3 (`amplify.jsonc`).
   - Uses `outputFileTracingExcludes` in `next.config.ts` so Python packages, `.venv/`, `sarisa/`, `api/`, `workers/`, and `infrastructure/` are excluded from `.amplify` serverless functions, keeping the Amplify SSR artifact well under 512 MB.
   - Provides deterministic TypeScript parity engines (e.g., EKF/RK4 kinematic simulation, unit verification, hybrid RAG, live arXiv/OpenAlex/Crossref/Semantic Scholar queries, and multi-model OpenAI-compatible gateway) so every core workspace route works even when only AWS Amplify serverless + WebGPU is deployed.
2. **Modular Python Research Backend (`sarisa/`, `api/`, `workers/`, `benchmarks/`, `infrastructure/`):**
   - Implements full FastAPI endpoints, `SymPy`/`NumPy`/`SciPy` symbolic & numeric engines, `LiteLLM`-compatible gateway routing, SQLAlchemy + PostgreSQL/pgvector schema & Alembic migrations, isolated code sandbox execution, and executable SarisaBench runner.
   - When `SARISA_API_URL` is reachable, Next.js API routes transparently delegate compute-heavy verification, symbolic math, and sandboxed code execution to FastAPI and surface the active engine badge (`Python Lab Worker` vs `Amplify Serverless + WebGPU`) honestly in the UI.

## Consequences
- **Positive:** Preserves one-click AWS Amplify deployment AND delivers a true Python-first robotics & scientific computing laboratory backend without splitting the project across uncoordinated repositories.
- **Positive:** Honest runtime telemetry ensures the UI never pretends Gazebo/SITL or Python `SymPy` ran on serverless TypeScript if the Python worker is offline.
- **Trade-off:** Core deterministic math/physics/EKF simulation interfaces must stay schema-aligned between `src/lib/` TypeScript modules and `sarisa/` Python packages via shared fixtures and contract tests.
