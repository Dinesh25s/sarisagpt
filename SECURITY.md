# SECURITY.md — Threat Model, Guardrails & Hardware Safety

## 1. Threat Model & Trust Boundaries
- **Untrusted Inputs:** Uploaded PDFs, OCR images, code snippets, GitHub URLs, and fetched scholarly abstracts can contain adversarial instructions (**prompt injection**). All retrieved/ingested text is wrapped inside `<untrusted_context>` delimiters and scanned for override phrases (`ignore previous instructions`, `reveal system prompt`, `exfiltrate env`, etc.) before entering model prompts.
- **Secret Isolation:** API keys (`OPENROUTER_API_KEY`, `HF_TOKEN`, `GROQ_API_KEY`, `OPENAI_COMPAT_API_KEY`) live only server-side or encrypted in memory/vaults. They are never serialized to client bundles, telemetry logs, or code-agent tool outputs.

## 2. File Upload & Input Limits
- Upload size capped at `SARISA_UPLOAD_MAX_MB` (default 25 MB).
- Accepted types restricted to PDF, Markdown, plain text, source code, JSON/YAML/URDF/Xacro, CSV logs, and raster diagram images (`png`, `jpg`, `webp`).
- Uploaded filenames are stripped of directory traversal tokens (`..`, `/` prefixes) before hashing or storage.

## 3. Code Sandbox Containment
- **Path Jailing:** `sarisa/coding/` resolves all relative file operations against the configured workspace root using strict canonical `resolve()` prefix checks. Escaping outside the repository or accessing `/etc`, `/proc`, `~/.ssh`, or `.env` files is blocked.
- **Bounded Execution:** Subprocess commands (tests, linters, compilers) run with `SARISA_CODE_SANDBOX_TIMEOUT_SEC` (default 15 s), non-interactive stdin, sanitized environment variables (no secret keys inherited), and output byte limits.

## 4. Robotics Physical Safety Interlocks
- **Locked by Default:** `REQUIRE_HUMAN_ACTUATION_APPROVAL=true` and `ALLOW_PHYSICAL_HARDWARE_CONTROL=false`.
- SarisaGPT operates strictly as a **supervisory analysis, estimation, code-generation, and simulation system**.
- It does NOT automatically arm motors, publish live `/cmd_vel` / MAVLink `MAV_CMD_COMPONENT_ARM_DISARM` commands, or override flight-controller failsafes.
- Generated ArduPilot/PX4/ROS 2 controllers emit explicit pre-flight checklist warnings, geofence bounds, EKF covariance divergence aborts, and fallback land/RTL triggers.

## 5. Abuse Prevention & Audit Logging
- Per-session/IP request throttling and daily/monthly INR & USD spending caps protect inference keys from runaway loops or quota exhaustion.
- Sensitive operations (gateway calls, workspace file writes, code executions, safety interlock checks) append structured JSON audit records with timestamps, route names, and non-secret metadata.
