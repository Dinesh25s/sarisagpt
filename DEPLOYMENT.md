# DEPLOYMENT.md — Cloud Hosting, AWS Amplify & Docker Deployment Guide

## Supported Deployment Topologies

### Topology A: Zero-Backend AWS Amplify Serverless + WebGPU (₹0–₹1,200/month)
- **Target:** Next.js 15.5.31 SSR (`amplify.yml` -> `.next` or `amplify.jsonc` -> `.amplify`).
- **Included Capabilities:** Full 13-section Lab UI, Sarisa Core 11-mode gateway routing, live arXiv/OpenAlex/Crossref/Semantic Scholar research APIs, Hybrid BM25+Vector RAG (IndexedDB/Memory), TypeScript deterministic math/physics/unit verification, Flagship Drone Precision Landing EKF simulation, Jarvis Voice (`Kokoro-82M`), OCR (`tesseract.js`), 3D Telemetry Bay, and local WebGPU inference.
- **Bundle Guard:** `next.config.ts` configures `outputFileTracingExcludes` so Python packages stay excluded and `.amplify` remains ~105 MB (well within AWS Amplify's 512 MB cap).

### Topology B: Hybrid Full Laboratory Stack (₹2,000–₹4,500/month)
- **Frontend:** AWS Amplify Hosting or Vercel / Cloudflare / Nginx proxy pointing `SARISA_API_URL` to the Python backend.
- **Backend (`api/` + `sarisa/` + `workers/`):** Single 2 vCPU / 4–8 GB RAM container/VPS (AWS Lightsail, Hetzner, Oracle, or ECS) running:
  - FastAPI (`uvicorn api.main:app`) with SymPy/NumPy/SciPy, SarisaBench runner, sandboxed test runner, and EKF/SITL simulation bridge.
  - PostgreSQL 16 + `pgvector` + Alembic migrations.
  - Redis for prompt cache & rate limiting.
- **Self-Hosted Optional GPU:** When deploying dedicated GPUs (e.g., RunPod/Lambda/L4/A10G), serve `Gemma-4-26B-A4B-it` or `Qwen4-35B-A3B` via vLLM/SGLang and configure `OPENAI_COMPAT_BASE_URL`.

## Docker Compose Quick Deploy
```bash
cp .env.example .env
docker compose up -d --build
```
Check health endpoints:
- Frontend: `http://127.0.0.1:43128/api/health`
- Python API: `http://127.0.0.1:8000/health`

## AWS Amplify Build Configuration
- Build spec: `amplify.yml` (runs `npm ci`, `npm run build`).
- Gen 3 compute adapter: `amplify.jsonc` (`npm run amplify:package`).
- Bundle guard verification: `.amplify/` must stay strictly `< 512 MB` (measured: `105 MB`).

## Environment Variable Checklist
| Variable | Scope | Required | Default / Safe Posture |
|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Frontend / Amplify | Yes (prod) | `https://sarisagpt.amplify.app` |
| `SARISA_API_URL` | Frontend SSR bridge | Hybrid mode | Empty in Amplify standalone; `http://<backend>:8000` in hybrid |
| `SARISA_INTERNAL_API_KEY` | SSR <-> FastAPI header | Recommended (hybrid) | Secret token enforced via `x-sarisa-internal-key` when set |
| `SARISA_CORS_ORIGINS` | FastAPI CORS | Hybrid | Comma-separated origin allowlist (no wildcard `*`) |
| `SARISA_RATE_LIMIT_RPM` | FastAPI middleware | No | `120` req/min per IP |
| `DATABASE_URL` | Python API | Hybrid | `sqlite:///./sarisagpt_lab.db` fallback or `postgresql+psycopg2://...` / `asyncpg` |
| `OPENROUTER_API_KEY` / `HF_TOKEN` / `GROQ_API_KEY` | Inference Gateway | Optional | Server-side only; zero-cost local WebGPU works without keys |
| `SARISA_DAILY_BUDGET_INR` / `SARISA_MONTHLY_BUDGET_INR` | Cost guardrails | No | `150` / `3500` INR; `SARISA_LOW_COST_MODE=true` |
| `ALLOW_PHYSICAL_HARDWARE_CONTROL` | Safety interlock | **Critical** | `false` (must stay `false` in web deployments) |
| `REQUIRE_HUMAN_ACTUATION_APPROVAL` | Safety interlock | **Critical** | `true` |

## Deployment Runbook
1. **Pre-Flight Quality Gate:**
   - Run `.venv/bin/pytest tests/python`, `.venv/bin/ruff check`, `.venv/bin/mypy`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run amplify:package`.
2. **Database Backup & Migrations (Backend Host):**
   - SQLite snapshot: `.venv/bin/python scripts/backup_restore_db.py backup --db-url "$DATABASE_URL" --output-dir ./artifacts/backups`
   - Postgres snapshot: `pg_dump "$DATABASE_URL" > sarisagpt_$(date +%Y%m%d).sql`
   - Apply schema: `.venv/bin/alembic upgrade head`
3. **Start / Update Services & Smoke Checks:**
   - Local full stack: `docker compose up -d --build` (or `uvicorn api.main:app` + `npm run start`).
   - Verify Backend Liveness & DB Readiness:
     - `curl -sf http://127.0.0.1:8000/health` (`actuation_locked: true`)
     - `curl -sf http://127.0.0.1:8000/ready` (`ready: true, database_connected: true`)
     - `curl -sf http://127.0.0.1:43128/api/health` (`ok: true`)
4. **Release Gate:**
   - Only trigger GitHub Environment `production` approval after `staging` checks pass and `/ready` returns HTTP `200`.

## Deployment Verification Posture & External Blockers
- **Local Pre-Flight Passed:** Clean `npm ci`, `npm run typecheck`, `npm run lint`, `vitest run` (`22/22`), `next build`, `amplify:package` (`.amplify/`), `ruff check`, `mypy`, `pytest` (`40/40`), `SarisaBench` (`20/20` Python, `13/13` TS), and live FastAPI + Next.js Chrome CDP E2E (`13` sections, `0` console errors) passed.
- **External Blockers (Require Human Action):**
  1. GitHub Actions CI runners on `Dinesh25s/sarisagpt` report billing lock (`The job was not started because your account is locked due to a billing issue`).
  2. `docker` CLI/daemon is not installed on the local audit workstation (`docker: command not found`).
  3. Remote AWS Amplify SSR app (`https://sarisagpt.amplify.app` currently serves `main` v2.0 before PR #1 merge), backend container host, and DNS cutover require external AWS credentials and human billing/infrastructure/merge approval.

## Rollback Instructions
1. **AWS Amplify Frontend Rollback:** Re-promote the previous passing build deployment directly from AWS Amplify Console -> Hosting -> Deployments, or revert the merge commit on `main` (`git revert -m 1 <merge_sha>`) to trigger rebuild.
2. **Python Backend Container Rollback:** `docker compose down && git checkout <previous-tag-or-sha> && docker compose up -d --build`.
3. **Database Recovery:**
   - SQLite: `.venv/bin/python scripts/backup_restore_db.py restore --backup-file ./artifacts/backups/<snapshot>.db --db-url "$DATABASE_URL"`
   - PostgreSQL: restore pre-migration `pg_dump` file and run `.venv/bin/alembic downgrade -1` if schema changed.
