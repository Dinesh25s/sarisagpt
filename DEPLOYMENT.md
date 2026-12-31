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
- Required Amplify environment variables (optional unless cloud APIs desired): `OPENROUTER_API_KEY`, `HF_TOKEN`, `GROQ_API_KEY`, `SARISA_API_URL`, `SARISA_DAILY_BUDGET_INR`, `SARISA_MONTHLY_BUDGET_INR`.
