# DEVELOPMENT.md — Developer Setup & Workflow

## Prerequisites
- **Node.js:** 22.x (`npm`)
- **Python:** 3.11 or 3.12 (`pip`, `venv`)
- **Optional:** Docker & Docker Compose (for PostgreSQL + `pgvector` + Redis), `g++` / `cmake` (for C++ ROS 2 snippet compilation checks)

## Local Setup

### 1. JavaScript / Next.js Frontend
```bash
npm install
npm run copy:pdfworker
cp .env.example .env.local
npm run dev
```

### 2. Python Backend & Scientific Engines
```bash
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn api.main:app --host 127.0.0.1 --port 8000 --reload
```

### 3. Optional Full Stack via Docker Compose
```bash
docker compose up --build
```

## Coding Standards
- **TypeScript:** Strict mode (`tsc --noEmit`), Next.js ESLint (`npm run lint`), unit tests (`npm test` via Vitest).
- **Python:** Type-checked with `mypy`, linted/formatted with `ruff`, tested with `pytest`.
- **Hybrid Parity:** Deterministic algorithms mirrored between `src/lib/` and `sarisa/` must produce identical structured outputs within numerical tolerances (`1e-6`).
- **Bundle Discipline:** Keep non-JS Python directories listed under `outputFileTracingExcludes` in `next.config.ts` so AWS Amplify SSR bundles stay well under 512 MB.

## Testing Commands
```bash
# TypeScript
npm run typecheck
npm run lint
npm test

# Python
.venv/bin/ruff check sarisa api workers benchmarks tests/python
.venv/bin/mypy sarisa api workers benchmarks
.venv/bin/pytest

# AWS Amplify Build Check
npm run build && npm run amplify:package
```
