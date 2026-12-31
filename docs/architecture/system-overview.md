# SarisaGPT System Architecture Overview

```
+-------------------------------------------------------------------------+
|                   Next.js 15 App Router Frontend (src/)                  |
|  13 Lab Workspaces | KaTeX Math | Plotly/SVG Charts | 3D Telemetry Bay   |
|  Jarvis Voice Studio (Kokoro-82M + WebSpeech) | WebGPU Local Inference   |
+------------------------------------+------------------------------------+
                                     |
                     REST / SSE (/api/gateway, /api/research,
                     /api/math, /api/physics, /api/robotics,
                     /api/code, /api/bench, /api/projects)
                                     |
          +--------------------------+--------------------------+
          |                                                     |
          v (When SARISA_API_URL connected)                     v (Amplify Serverless Fallback)
+-----------------------------------+              +-----------------------------------+
|   Python FastAPI Service (api/)   |              |   Next.js Serverless Parity       |
|   Modular Domain Core (sarisa/)   |              |   Deterministic TS Solvers        |
+--+-----+------+------+-----+------+              |   arXiv/OpenAlex/Crossref Fetch   |
   |     |      |      |     |                     |   Hybrid BM25+Vector RAG          |
   v     v      v      v     v                     +-----------------------------------+
Model  Research Code  Math/  Robotics/
Gateway Engine  Agent Physics EKF Lab
   |                           |
   v                           v
PostgreSQL + pgvector      Workers & SarisaBench
Redis Cache / Rate Limit   ArduPilot/PX4 SITL Adapter
```

## Key Data & Safety Flows
- **Prompt Injection Defense:** Uploaded PDFs, OCR text, and fetched web/paper snippets are wrapped in `<untrusted_context>` isolation envelopes and scanned for override directives before prompt injection.
- **Physical Safety Interlock:** `REQUIRE_HUMAN_ACTUATION_APPROVAL=true` and `ALLOW_PHYSICAL_HARDWARE_CONTROL=false` by default; Robotics Lab generates supervisory code, math derivations, simulation trajectories, and ROS 2 artifacts without direct actuator authority.
- **Cost & Token Ledger:** Every provider request estimates/records prompt, completion, cached tokens, latency, INR/USD cost, and fallback chain against daily/monthly budgets.
