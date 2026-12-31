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
- **OS Resource Bounds & Scrubbed Environment:** Subprocess commands (tests, linters, compilers) run under POSIX `resource.setrlimit` bounds (`RLIMIT_CPU`, `RLIMIT_FSIZE`, `RLIMIT_NOFILE`, `RLIMIT_AS`), `start_new_session=True`, explicit secret-free `PATH`/`HOME`/`LANG` environment variables (never inheriting `OPENROUTER_API_KEY`, `HF_TOKEN`, `GROQ_API_KEY`, or cloud credentials), and output secret redaction.
- **Gated Git Controls:** Creating branches or committing files enforces branch regex validation (`SAFE_BRANCH_RE`) and requires `human_approved=True`.

## 4. Robotics Physical Safety Interlocks
- **Locked by Default:** `REQUIRE_HUMAN_ACTUATION_APPROVAL=true` and `ALLOW_PHYSICAL_HARDWARE_CONTROL=false`.
- SarisaGPT operates strictly as a **supervisory analysis, estimation, code-generation, and simulation system**.
- It does NOT automatically arm motors, publish live `/cmd_vel` / MAVLink `MAV_CMD_COMPONENT_ARM_DISARM` commands, or override flight-controller failsafes.
- Generated ArduPilot/PX4/ROS 2 controllers emit explicit pre-flight checklist warnings, geofence bounds, EKF covariance divergence aborts, and fallback land/RTL triggers.

## 5. API Hardening, XSS Allowlist & Audit Logging
- **Backend Auth & Origin Policy:** `api/main.py` enforces configurable `CORSMiddleware` allowlists (`SARISA_CORS_ORIGINS`), constant-time `x-sarisa-internal-key` verification (`hmac.compare_digest`) when `SARISA_INTERNAL_API_KEY` is configured, and `SlidingWindowRateLimiter` HTTP `429 Retry-After` enforcement.
- **Client XSS Protection:** Rendered chat markdown passes through [`sanitizeHtml`](src/lib/security-guards.ts) enforcing a strict HTML tag/attribute allowlist blocking `<script>`, `<iframe>`, `<svg>`, `<object>`, event handlers (`on*`), and `javascript:`/`vbscript:` URIs.
- **Observability & Backups:** Requests receive `X-Request-ID` tracing headers and emit JSON structured logs without logging prompts or secret tokens. Consistent database backups are verified with `scripts/backup_restore_db.py` (`PRAGMA integrity_check`).
