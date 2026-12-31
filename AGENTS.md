# AGENTS.md — SarisaGPT Reasoning & Specialist Agent Architecture

## Design Philosophy
SarisaGPT strictly separates **orchestration logic** from **verifiable domain execution**. LLMs plan, synthesize, and critique; deterministic engines compute mathematics, check dimensions, fetch live papers, execute bounded code tests, and simulate physical state estimation.

## 12-Step Observable Workflow Engine (`sarisa/reasoning/` & `src/lib/reasoning-engine.ts`)
Every complex request progresses through a bounded, cancellable state machine emitting concise, user-safe reasoning summaries (never leaking raw internal chain-of-thought):
1. **Intent & Domain Classification** (Research / Math / Physics / Robotics / Coding / General)
2. **Routing Mode Resolution** (Selects one of 11 Sarisa Core modes + budget check)
3. **Security & Injection Screen** (Scans attachments & URLs as `<untrusted_context>`)
4. **Workspace & Project Memory Hydration** (Active project files, prior EKF/sim context, pinned model)
5. **Literature & Knowledge Retrieval** (arXiv/OpenAlex/Semantic Scholar + Hybrid RAG chunks)
6. **Hypothesis / Equation Formulation** (Symbolic derivations & assumptions list)
7. **Tool & Code Synthesis** (Multi-file patches, ROS 2 nodes, simulation configs)
8. **Deterministic Verification** (SymPy/NumPy/unit check, linter, pytest/vitest, EKF simulation)
9. **Bounded Revision Loop** (Max `max_iterations=3`, auto-repairs failed equations/tests within token/time cap)
10. **Epistemic Grounding Pass** (Tags every claim: Peer-Reviewed / Preprint / Executed Simulation / Established Knowledge / Unverified Hypothesis)
11. **Artifact & Chart Packaging** (Generates `.ipynb`, CSV, diff patches, BibTeX, SVG plots)
12. **Usage & Audit Commit** (Logs tokens, INR/USD cost, latency, fallback trace)

## Specialist Roles
- **Sarisa Core Router:** Cost/latency/capability optimizer; respects model pinning and license warnings.
- **Sarisa Research Agent:** Live scholarly fetcher + strict citation-integrity enforcer.
- **Sarisa Code Agent:** Path-sandboxed repo explorer, patch author, and test runner.
- **Sarisa Math & Physics Verifier:** Symbolic equivalence, residual checking, and SI dimensional analysis.
- **Sarisa Robotics & Lab Engineer:** Control theory (EKF/PID/MPC), URDF/ROS 2 analyzer, and MAVLink/SITL adapter with locked hardware actuation interlocks.

## Hard Guardrails for All Agents
- Never fabricate DOI/arXiv IDs, benchmark percentages, or simulator outcomes.
- Never claim `Kimi-K3.1-Pro` is unrestricted open-source (always mark Restricted Custom License).
- Never bypass `ALLOW_PHYSICAL_HARDWARE_CONTROL=false` without explicit human-in-the-loop confirmation flags.
