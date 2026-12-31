# SarisaGPT Production Gap Analysis & Audit Inventory

**Audit Date:** December 31, 2026  
**Audited Revision:** `main` @ `953570d` -> Feature Branch `audit/production-hardening`  
**Audit Scope:** Full repository, live model catalog (`openrouter.ai/api/v1/models`), dependencies (`npm audit`, `pip check`), database schema/migrations (`alembic`), Docker Compose (`docker compose config`), AWS Amplify package, FastAPI & Next.js endpoints, and robotics/math physics accuracy.

---

## 1. Baseline Verification Snapshot (Observed Before Hardening)

| Check | Status | Evidence |
|---|---|---|
| `pytest tests/python` | PASS | 14 passed (2.72s) |
| `ruff check` | PASS | 0 issues |
| `mypy sarisa api workers benchmarks` | PASS | 0 issues across 42 files |
| `tsc --noEmit` & `eslint` | PASS | 0 errors, 0 warnings |
| `vitest run` | PASS | 3 files, 13 passed |
| `next build` & `amplify:package` | PASS | `105M .amplify` (29 routes) |
| `pip check` | PASS | No broken Python dependencies |
| `alembic upgrade head` (temp SQLite) | PASS | Clean schema creation (`ALEMBIC_OK`) |
| `docker compose config -q` | **FAIL (Gap)** | Failed when `.env` does not exist (`stat .env: no such file`) |
| `npm audit --omit=dev` | **WARN (7 vulns)** | High advisories in `pdfjs-dist`, `tar`, `postcss` (`next`), `sharp` (`kokoro-js`) |

---

## 2. Feature Inventory Classification

| Subsystem | Classification | Location | Evidence / Notes |
|---|---|---|---|
| **AWS Amplify SSR + Next.js 15 Shell** | `VERIFIED` | `next.config.ts`, `amplify.yml`, `amplify.jsonc` | Builds cleanly; `.amplify` = 105 MB (< 512 MB cap) |
| **Multi-Model Gateway & 11 Routing Modes** | `PARTIAL` | `sarisa/model_gateway/`, `sarisa/routing/`, `src/app/api/chat/route.ts` | Routing & fallback work, but lacks per-provider circuit breaker, per-request cost enforcement, SSE UI streaming, live OpenRouter Dec 2026 price sync (`$0.02/$0.15` for Qwen4), and Python parity for `SmolLM2`/`Llama-3.3` |
| **Deep Scientific Research Engine** | `PARTIAL` | `sarisa/research/engine.py`, `src/lib/research-engine.ts` | Real arXiv/OpenAlex/Crossref/Semantic Scholar calls work; lacks query planning, `429` retry-after backoff, contradiction detection, prompt-injection screening on fetched abstracts, and Markdown/PDF brief exports |
| **Robotics Knowledge & EKF Lab** | `PARTIAL` | `src/lib/robotics-math.ts`, `sarisa/robotics/engine.py`, `sarisa/simulation/ekf_precision_landing.py` | 9-state Joseph EKF works (`0.194 m` vs `1.2284 m` raw GPS); **CRITICAL GAP**: [`calculateUrdfInertia`](src/lib/robotics-math.ts#L199-L250) hardcodes Z-axis cylinder alignment without axis selector, parallel-axis theorem offset, or triangle-inequality validation; lacks Python FK/IK/PID/MPC & swapped-inertia regression tests |
| **Mathematics & Physics Engines** | `PARTIAL` | `sarisa/mathematics/engine.py`, `sarisa/physics/engine.py`, `src/lib/math-physics-engine.ts` | SymPy diff/int & RK4 oscillator pass; lacks ODE (`dsolve`), linear system ($Ax=b$), SciPy optimization, and TS `MathematicsPanel` drops `solve`/`taylor` back to `evaluate` in serverless mode |
| **Autonomous Coding Agent (Sarisa Code)** | `PARTIAL` | `sarisa/coding/agent.py`, `src/app/api/code/route.ts` | Path jail, diff, AST, and subprocess runner work; missing structured `inspect->plan->edit->test->retry->review` loop, `RLIMIT_CPU`/`RLIMIT_AS` OS bounds, git branch/commit/PR helpers, and syntax-colored diff UI |
| **Knowledge Management & Hybrid RAG v2** | `PARTIAL` | `sarisa/knowledge/rag.py`, `src/lib/hybrid-rag.ts`, `infrastructure/db/` | Deduplication & BM25+RRF work in memory/IndexedDB; **MISSING ENDPOINTS** in `api/main.py` (`/v1/rag/*`), and SQLAlchemy ORM persistence is not wired into `KnowledgeIndex`/`MemoryStore`/`UsageLedger` |
| **Security, Reliability & Backups** | `PARTIAL` | `sarisa/security/guards.py`, `api/main.py`, `src/components/MarkdownMessage.tsx` | Injection detector & actuation lock work; `api/main.py` lacks CORS, `x-sarisa-internal-key` auth, rate-limit middleware, `/ready` readiness check, and structured request-ID logging; `MarkdownMessage` needs strict allowlist HTML sanitizer; no DB backup/restore script |
| **Frontend & 13-Section Laboratory UX** | `PARTIAL` | `src/components/SarisaGptWorkspace.tsx`, `src/components/panels/*` | All 13 nav views & `/cloud.html` render cleanly; lacks live chat token streaming, active project model pinning in Chat, colored code diffs, and Markdown/PDF research export UI; remote browser sandbox proxy blocked loopback `POST` (`403`) |
| **SarisaBench Evaluation Platform** | `PARTIAL` | `benchmarks/sarisabench/runner.py`, `src/lib/sarisabench.ts` | 11 Python + 6 TS executable tests pass; needs expansion with adversarial citation hallucination, unit mismatches, coordinate frame flips, swapped inertia axes, prompt injection, and sandbox escape regressions |

---

## 3. Prioritized Gap Register

| ID | Severity | Area | Gap Description & Evidence | Owner / Module | Proposed Fix | Acceptance Test |
|---|---|---|---|---|---|---|
| **GAP-01** | **High** | Git / Governance | Changes sitting on `main` without feature branch PR workflow | Git / Release | Work exclusively on `audit/production-hardening`, commit milestones, push & open PR | `git branch --show-current == audit/production-hardening` & open PR |
| **GAP-02** | **High** | Security / API | `api/main.py` missing internal API key check (`x-sarisa-internal-key`), CORS policy, rate-limiter middleware enforcement, and `/ready` check | Security / FastAPI | Add middleware verifying optional `SARISA_INTERNAL_API_KEY`, configurable `CORSMiddleware`, `SlidingWindowRateLimiter`, request-ID JSON logs, and `/ready` | Pytest verifies 401 on invalid key when configured, 429 on flood, `/ready` 200 |
| **GAP-03** | **High** | Robotics Accuracy | `calculateUrdfInertia` lacks cylinder axis selection (`x|y|z`), `<origin>` parallel-axis theorem, and triangle-inequality validation; no Python inertia/PID/IK regression suite | Robotics Engineer | Add 3D axis-aware + parallel-axis inertia & physical validity checks in TS & Python, plus 2-DOF IK, PID step metrics, and NED/FRD matrix validation | Pytest + Vitest regression cases fail invalid inertias / wrong axes |
| **GAP-04** | **High** | Persistence / RAG | `api/main.py` exposes no `/v1/rag/*` routes; SQLAlchemy ORM models unused at runtime; no backup/restore CLI | Backend / Data | Wire SQLite/PostgreSQL SQLAlchemy repository layer for Projects, RAG, UsageLedger & add `/v1/rag/ingest`, `/v1/rag/search`, `/v1/rag/{id}` + backup/restore script | Restarting store/service preserves indexed docs & projects; backup restore test passes |
| **GAP-05** | **High** | Dependencies | `npm audit --omit=dev` flags high advisories in `pdfjs-dist` & `tar` (`pdfjs-dist` JS execution GHSA-hq66-cqwq-w95j) | DevSecOps | Run non-breaking `npm audit fix` & verify PDF worker + tests still pass; document non-fixable upstream `next`/`kokoro-js` posture (`sharp: false` aliased) | `npm audit --omit=dev` reduced; `npm run copy:pdfworker && npm test && npm run build` passes |
| **GAP-06** | **Medium** | Multi-Model Gateway | `MODEL_REGISTRY` prices/contexts drifted from live Dec 31, 2026 OpenRouter catalog; missing provider `CircuitBreaker`, `max_cost_per_request_usd` cap, structured JSON validation, and SSE streaming chat | AI Architect | Sync verified Dec 2026 prices/modalities (`qwen/qwen4-35b-a3b` `$0.02/$0.15`, `deepseek-v4.1-flash-1214` 1M ctx + vision `$0.15/$0.60`, `gemma-4-26b-a4b-it` `$0.0455/$0.221`), add circuit breaker + cost cap + SSE `/api/chat?stream=1` | Unit tests verify all 11 modes, circuit breaker open/half-open, and cost ceiling enforcement |
| **GAP-07** | **Medium** | Research Engine | External abstracts bypass prompt-injection sanitizer; missing query planner, 429 retry-after backoff, contradiction detection & Markdown/PDF export | Research Lead | Add `QueryPlanner`, retry-after backoff, injection scrubbing on abstracts, consensus/contradiction detector, and Markdown + print-to-PDF export | Pytest verifies 429 backoff, abstract injection redaction & contradiction flags |
| **GAP-08** | **Medium** | Math & Physics | TypeScript fallback maps `solve`/`taylor`/`factor` silently to `evaluate`; Python lacks `dsolve` ODE, $Ax=b$ solver & constrained SciPy optimization | Math Lead | Implement real polynomial/quadratic root solver & Taylor series in TS, add `dsolve` ODE / linear solve / SciPy optimization in Python | Pytest + Vitest verify ODE, linear systems, Taylor residuals & boundary cases |
| **GAP-09** | **Medium** | Coding Agent | Missing `inspect->plan->edit->test->diagnose->retry->review` loop, `RLIMIT_CPU`/`RLIMIT_AS` OS bounds, and read/gated git diff/branch helpers | Systems Lead | Implement `CodingTaskRunner` controlled loop with resource limits + git inspection/commit helpers behind `human_approved` gate + color diff UI | Pytest verifies OS resource-limit execution, loop retry termination & git safety gate |
| **GAP-10** | **Medium** | Docker / Deployment | `docker-compose.yml` errors when `.env` is absent; missing backup/restore runbook, rollback playbook & GitHub staging/prod approval gate | DevSecOps | Use optional `env_file` syntax, verify container/service startup, add runbook & rollback steps to `DEPLOYMENT.md` & CI approval gate | `docker compose config -q` exits 0 without `.env` present |
| **GAP-11** | **Low/Medium** | SarisaBench & UX | `SarisaBench` has 11 cases; `SarisaGptWorkspace` lacks SSE chat streaming, active project model pinning wiring, and strict HTML tag allowlist in `MarkdownMessage` | QA / Frontend | Expand `SarisaBench` to 22+ executable cases incl. adversarial cases; wire project pinning + streaming UI + strict sanitizer + syntax-highlighted diffs | All 22+ SarisaBench cases pass (`100%`) + browser/Playwright checks pass |
