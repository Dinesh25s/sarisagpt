# SarisaGPT Architecture

See [ADR 001](docs/adr/001-hybrid-amplify-python-architecture.md) and [System Overview](docs/architecture/system-overview.md) for architecture diagrams and boundary rationale.

## Architectural Layers

### 1. Presentation Layer (`src/app/`, `src/components/`)
- Next.js 15.5.31 App Router + Tailwind CSS 4 + KaTeX math rendering + Three.js 3D Telemetry Bay + Kokoro-82M Jarvis Voice Studio.
- Organized into 13 dedicated laboratory sections:
  `Home`, `Chat Workspace`, `Deep Research`, `Coding Workspace`, `Mathematics`, `Physics`, `Robotics Lab`, `Scientific Experiments`, `Knowledge Base`, `Projects`, `Model Management`, `Usage & Cost Analytics`, `Settings`.

### 2. Next.js API & Parity Engine (`src/app/api/`, `src/lib/`)
- Exposes REST/streaming endpoints under `/api/*`.
- Inspects `SARISA_API_URL`: if the Python FastAPI backend responds cleanly, delegates compute-heavy symbolic/numerical/sandbox/benchmark work to Python; otherwise executes deterministic TypeScript parity implementations so AWS Amplify serverless deployments stay functional with honest capability flags.

### 3. Modular Python Core (`sarisa/` & `api/`)
- `sarisa/core/`: Settings, exceptions, epistemic tagging, structured 12-step execution metadata.
- `sarisa/model_gateway/`: LiteLLM / OpenAI-compatible multi-provider adapter, health checks, fallback chains, retry & timeout handling.
- `sarisa/routing/`: Sarisa Core complexity/cost classifier across all 11 routing modes.
- `sarisa/reasoning/`: Bounded 12-step observable workflow engine with budget caps and cancellation.
- `sarisa/research/`: Real arXiv Atom, OpenAlex REST, Crossref REST, and Semantic Scholar Graph API clients + bibliography exporter.
- `sarisa/knowledge/`: Hybrid chunker, SHA-256 deduplicator, BM25 + vector reranker, metadata filters, untrusted-context wrapper.
- `sarisa/coding/`: Path-jailed workspace scanner, AST/static verifier, unified diff generator, timeout-bounded sandbox runner.
- `sarisa/mathematics/` & `sarisa/physics/`: SymPy symbolic math, SciPy/NumPy numerical ODE/linear solvers, Pint-style SI dimensional analyzer, Jupyter `.ipynb` generator.
- `sarisa/robotics/` & `sarisa/simulation/`: URDF/Xacro parser, ROS 2 launch/package inspector, EKF/UKF/PID/MPC analytical & numerical telemetry simulator, ArduPilot/PX4 MAVLink SITL adapter (honestly gated on live simulator binary), and default-locked physical actuation interlocks.
- `sarisa/verification/`: SarisaBench evaluator & ground-truth verifiers.
- `sarisa/observability/` & `sarisa/security/`: Token/INR/USD ledger, prompt-injection scanner, rate limiter, audit logging.
- `sarisa/memory/`: Project, session, and experiment state management.

### 4. Persistence & Infrastructure (`infrastructure/`, `workers/`, `benchmarks/`)
- SQLAlchemy ORM & Alembic migrations targeting PostgreSQL + `pgvector` (plus zero-config SQLite fallback for local development).
- Docker Compose orchestration for API, Postgres/pgvector, Redis, and optional web container.
