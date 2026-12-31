# Changelog

All notable changes to **SarisaGPT** are documented in this file.

## [2.1.0] - 2026-12-31 — Production Hardening Audit (Phases A–M)

### Added
- **Gap Analysis & Release Runbooks:** Added `docs/PRODUCTION_GAP_ANALYSIS.md` (`GAP-01`–`GAP-11` audit & resolution ledger), SQLite hot backup/integrity-check/restore CLI (`scripts/backup_restore_db.py`), production env checklist, staging/production CI approval gates (`.github/workflows/ci.yml`), and rollback procedures in `DEPLOYMENT.md`.
- **Persistence & API Surface:** Wired SQLAlchemy 2.x repository persistence (`DatabaseRepository`) across `KnowledgeIndex`, `MemoryStore`, and `UsageLedger`, plus `/ready`, `/metrics`, `/v1/projects`, `/v1/projects/{id}/pin-model`, `/v1/rag/*`, `/v1/robotics/{inertia,ik-2dof,pid-step,mpc-2d}`, `/v1/math/{linear-system,qp}`, and `/v1/code/{git,loop}`.
- **Robotics, Math & Scientific Research Engines:** Added axis-aware URDF/Steiner inertia tensor + Sylvester positive-definiteness validation, SO(3) rotation validator, NED/ENU transforms, 2-DoF planar IK, PID step, 2D MPC, SymPy `dsolve` ODE solver with backward residual check, SciPy `L-BFGS-B` constrained QP, TypeScript root-bracketing/Taylor/simplify solvers, query planning, `429 Retry-After` backoff, contradiction detection, epistemic classification, and prompt-injection delimiters.
- **Expanded SarisaBench Suite:** Expanded Python SarisaBench to 20 executable verification cases across 8 domains (plus 11-route comparative matrix saved to `artifacts/sarisabench_latest.json`) and TypeScript SarisaBench to 13 cases.
- **Frontend Laboratory Integrations:** Added live SSE `stream: true` Chat Workspace token streaming, project selector & pinned model badge, research contradiction/epistemic UI cards, Markdown/PDF research exports, color-coded coding diffs, git branch pill, and Sandbox Agent Loop trigger.

### Security & Reliability
- Added strict HTML tag/attribute/URI allowlist `sanitizeHtml` blocking `<script>`, `<iframe>`, `<svg>`, `<object>`, `on*`, and `javascript:` in `MarkdownMessage`.
- Isolated Sarisa Code subprocess execution using POSIX `resource.setrlimit` (`RLIMIT_CPU`, `RLIMIT_FSIZE`, `RLIMIT_NOFILE`, `RLIMIT_AS`), minimal secret-free environment variables, bounded `CodingTaskRunner`, and explicit `human_approved=True` gating for git branch/commit writes.
- Added FastAPI `CORSMiddleware` allowlist, sliding-window IP rate limiter (`429 Retry-After: 60`), `hmac.compare_digest` internal API key check (`x-sarisa-internal-key`), `CircuitBreaker`, `max_cost_per_request_usd` caps, and structured JSON request logging with `X-Request-ID`.
- Preserved physical hardware actuation interlock (`ALLOW_PHYSICAL_HARDWARE_CONTROL=false`, `REQUIRE_HUMAN_ACTUATION_APPROVAL=true`).
- Upgraded vulnerable `pdfjs-dist` via `npm audit fix` (reducing `npm audit --omit=dev` findings from 7 to 6; 0 critical advisories remaining).

### Verified
- Python checks (`40 passed` pytest, `ruff`, `mypy` across 44 files), TypeScript checks (`tsc --noEmit`, `eslint`, `vitest`: `22 passed` across 4 suites, `next build`, `amplify:package`), clean `npm ci` from updated `package-lock.json`, SarisaBench (`20/20` Python, `13/13` TypeScript), and live FastAPI + Next.js headless Chrome CDP E2E across all 13 sections (`0` console/page errors).
- **Fixed in Hardening Continuation:** Synchronized `@esbuild/*@0.28.2` optional entries in `package-lock.json`; fixed `/api/physics` and `/api/robotics` `ekf_landing` camelCase-to-snake_case Python bridges; wired `/v1/math/{linear-system,qp}` and `/v1/robotics/{inertia,ik-2dof,pid-step,mpc-2d}` + Rotor Hover end-to-end in UI; shared singleton `circuit_breaker` & added OpenAI `tools`/`tool_calls` + true upstream SSE streaming (`/v1/gateway/stream` + `/api/chat`); executed secondary research subqueries (`subqueries[:2]`) and stripped Crossref JATS XML abstracts; fixed isolated-snapshot `.venv/bin` resolution in `CodeWorkspaceAgent`; added human-approved `/v1/code/git/{branch,commit}` routes + UI controls; synced browser Knowledge Base ingest/delete with `/api/rag`; and added WebGL pre-flight detection in `TelemetryBay3D.tsx`.
- **Remaining Blockers Reported Honestly:** GitHub Actions workflows for `Dinesh25s/sarisagpt` are currently blocked by GitHub's runner billing lock; `docker` CLI is not installed in the audit host environment; remote AWS Amplify / VPS / custom DNS deployment awaits external cloud credentials and human approval.

## [2.0.0] - 2026-12-31 — AI-Native Robotics & Scientific Research Laboratory
### Phases 0–7 Completed & Verified
- **Multi-Model Gateway & Sarisa Core (11 Routing Modes):** Added verified `Qwen/Qwen4-35B-A3B` (Apache 2.0), `deepseek-ai/DeepSeek-V4.1-Flash-1214` (MIT), `google/gemma-4-26B-A4B-it` (Apache 2.0), and optional restricted `moonshotai/Kimi-K3.1-Pro` (`Kimi K3.1 Pro License` — strictly flagged), automatic fallback chains, INR 2,000–5,000/month budget guardrails, and per-project model pinning.
- **Sarisa Research & Hybrid RAG v2:** Added real scholarly connectors for arXiv, OpenAlex, Crossref, and Semantic Scholar with BibTeX export, epistemic status tags, content-fingerprint deduplication, document versioning, collection filters, JSON export, and `<untrusted_context>` prompt-injection isolation.
- **Sarisa Code Workspace Agent:** Path-jailed workspace explorer, unified diff preview, `.patch` export, AST/JSON/URDF static validators, and isolated subprocess sandbox runner.
- **Sarisa Mathematics & Physics:** Safe SymPy symbolic verifier (`sarisa/mathematics/`) + TypeScript numerical parity, 7D SI dimensional checker, RK4 damped dynamics solver, rotor hover aerodynamics calculator, KaTeX equation rendering, and `.ipynb` Jupyter notebook export.
- **Sarisa Robotics & Flagship EKF Precision Landing Workflow:** 9-state Joseph-form EKF sensor fusion simulator (IMU + Barometer + AprilTag PnP + GPS under wind gusts & camera dropout), RMSE comparison vs Raw GPS & Complementary Filter, generated ROS 2 `rclpy` node, launch file, Dockerfile, MAVLink SITL runtime probe, URDF inspector, and locked physical hardware actuation interlocks.
- **SarisaBench & FastAPI Backend:** Unified FastAPI service (`api/main.py`), PostgreSQL/pgvector schema & Alembic migrations (`infrastructure/db/`), executable multi-domain benchmark runner (`benchmarks/sarisabench/`), opt-in redacted SFT JSONL exporter, Docker Compose, and GitHub Actions CI.
- **13-Section Laboratory UI:** Unified navigation across `Home`, `Chat Workspace`, `Deep Research`, `Coding Workspace`, `Mathematics`, `Physics`, `Robotics Lab`, `SarisaBench`, `Knowledge Base`, `Projects`, `Models`, `Usage & Cost`, and `Settings` while preserving Jarvis Voice Studio (`Kokoro-82M`), WebGPU inference, OCR RAG, and 3D Telemetry Bay.

## [1.0.0] - 2026-12-30
- Initial launch of **SARISAGPT** (`Dinesh25s/sarisagpt`) on Next.js 15.5.31 + AWS Amplify Gen 3 + WebGPU.
