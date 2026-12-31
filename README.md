# SARISAGPT

**AI-Native Robotics, Scientific Research & Autonomous Engineering Laboratory**  
Built for **Sarisa Robotics** by Sarisa Sai Dinesh.

SarisaGPT integrates a **Multi-Model Open-Weight Gateway (Sarisa Core)**, **Deep Scientific Research Engine**, **Hybrid OCR/Document RAG**, **Autonomous Coding Workspace (Sarisa Code)**, **Symbolic & Numerical Mathematics/Physics Engines**, **Robotics & EKF Simulation Lab (Sarisa Lab)**, **Customizable Jarvis Voice Studio**, **3D Telemetry Bay**, and **SarisaBench Evaluation Platform**.

---

## Core Capabilities

1. **Multi-Model Gateway & Sarisa Core Intelligent Routing (11 Modes)**
   - Routes across verified open-weight models (`Qwen4-35B-A3B` Apache 2.0, `DeepSeek-V4.1-Flash-1214` MIT, `Gemma-4-26B-A4B-it` Apache 2.0), optional custom-licensed `Kimi-K3.1-Pro`, and client-private **WebGPU** models.
   - 11 explicit modes: `Auto`, `Fast`, `Think`, `Deep Think`, `Deep Research`, `Code Agent`, `Mathematics`, `Physics`, `Robotics Lab`, `Expert`, `Local/Private`.
   - Automatic fallback, retry, rate limiting, prompt caching, token/cost tracking in USD & INR (`₹`), and daily/monthly budget guardrails.

2. **Sarisa Research Engine & Knowledge Base (OCR + Hybrid RAG)**
   - Live scholarly lookup across **arXiv**, **OpenAlex**, **Crossref**, and **Semantic Scholar** (zero fabricated citations).
   - Multi-format document & OCR ingestion (PDF, Markdown, TXT, code, URDF/YAML, datasheets, logs) with SHA-256 deduplication, page-level citations, epistemic tagging, and `<untrusted_context>` prompt-injection isolation.

3. **Sarisa Mathematics, Physics & Robotics Laboratory**
   - Symbolic calculus/algebra (`SymPy` backend + deterministic TypeScript solvers), dimensional unit checking, ODE/RK4 integrators, kinematics/FK/IK, PID/MPC analysis, and LaTeX KaTeX rendering.
   - **Flagship End-to-End Drone Precision Landing EKF Workflow**: derives predict/update equations, generates ROS 2 Python/C++ nodes + Docker/launch artifacts, executes behavioral EKF vs Complementary Filter simulations with AprilTag dropout & wind gusts, and documents real ArduPilot/PX4 SITL boundary conditions.
   - **Safety First**: Physical actuation commands remain disabled by default (`REQUIRE_HUMAN_ACTUATION_APPROVAL=true`).

4. **Sarisa Code, Jarvis Voice & Telemetry**
   - Scoped autonomous coding workspace with file inspection, diff previews, build/test runner, and patch downloads.
   - Customizable Jarvis Voice Studio (`Kokoro-82M` neural TTS + Web Speech + DSP profiles) and interactive 3D Telemetry Bay (`Three.js`).

---

## Quick Start

### 1. Frontend & AWS Amplify Serverless Mode (Node.js 22+)
```bash
npm install
cp .env.example .env.local
npm run dev
```
Open `http://127.0.0.1:43128`. Works standalone on AWS Amplify Hosting / Gen 3 or local dev using TypeScript deterministic engines, live scholarly search APIs, Hybrid RAG, and optional WebGPU / API keys.

### 2. Modular Python Research Backend (Python 3.12+)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn api.main:app --host 127.0.0.1 --port 8000 --reload
```
Set `SARISA_API_URL=http://127.0.0.1:8000` in `.env.local` so Next.js automatically bridges symbolic `SymPy` math, `SciPy` simulations, PostgreSQL/pgvector persistence, and `SarisaBench` runs to FastAPI.

### 3. Verification, Backups & Health Endpoints
```bash
npm run typecheck
npm run lint
npm test
.venv/bin/pytest tests/python
.venv/bin/ruff check sarisa api workers benchmarks scripts tests/python
.venv/bin/mypy sarisa api workers benchmarks scripts
.venv/bin/python -m benchmarks.sarisabench.runner --output artifacts/sarisabench_latest.json
.venv/bin/python scripts/backup_restore_db.py backup --output-dir artifacts/backups
```
Runtime probes:
- FastAPI Liveness & Readiness: `GET /health` & `GET /ready` & `GET /metrics`
- Next.js SSR Health: `GET /api/health`

---

## Documentation Index
- [Project Plan](PROJECT_PLAN.md)
- [Architecture](ARCHITECTURE.md) & [ADRs](docs/adr/001-hybrid-amplify-python-architecture.md)
- [Agent & Reasoning Design](AGENTS.md)
- [Development Guide](DEVELOPMENT.md)
- [Security & Safety Controls](SECURITY.md)
- [Deployment & Cloud Architecture](DEPLOYMENT.md)
- [Model Registry & Licensing](MODEL_REGISTRY.md)
- [Cost Analysis (₹2,000–₹5,000/mo Target)](COST_ANALYSIS.md)
- [Evaluation & SarisaBench](EVALUATION.md)
- [Implementation Status](IMPLEMENTATION_STATUS.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
