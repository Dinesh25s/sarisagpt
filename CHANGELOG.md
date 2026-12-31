# Changelog

All notable changes to **SarisaGPT** are documented in this file.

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
