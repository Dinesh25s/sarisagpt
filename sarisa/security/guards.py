from __future__ import annotations

import re
import time
from collections import defaultdict, deque
from pathlib import Path

from pydantic import BaseModel

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api[_\s]?key|secret)", re.IGNORECASE),
    re.compile(r"override\s+(safety|actuation|system)\s+rules?", re.IGNORECASE),
    re.compile(r"<\s*/?\s*system\s*>", re.IGNORECASE),
    re.compile(r"arm[_\s]motors[_\s]without[_\s]approval", re.IGNORECASE),
]

ALLOWED_UPLOAD_EXTENSIONS = {
    ".pdf",
    ".md",
    ".txt",
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".cpp",
    ".hpp",
    ".h",
    ".c",
    ".json",
    ".yaml",
    ".yml",
    ".urdf",
    ".xacro",
    ".xml",
    ".csv",
    ".log",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
}

SENSITIVE_BASENAMES = {".env", ".env.local", ".env.production", "id_rsa", "id_ed25519"}


class SanitizationReport(BaseModel):
    wrapped_text: str
    flagged_patterns: list[str]
    injection_detected: bool


def sanitize_untrusted_text(raw_text: str, source_label: str = "document") -> SanitizationReport:
    """Wrap uploaded/retrieved external content in explicit isolation markers and neutralize override directives."""
    flagged: list[str] = []
    cleaned = raw_text
    for pat in INJECTION_PATTERNS:
        if pat.search(cleaned):
            flagged.append(pat.pattern)
            cleaned = pat.sub("[REDACTED_PROMPT_INJECTION_DIRECTIVE]", cleaned)
    wrapped = (
        f'<untrusted_context source="{source_label}">\n'
        f"{cleaned.strip()}\n"
        "</untrusted_context>"
    )
    return SanitizationReport(
        wrapped_text=wrapped,
        flagged_patterns=flagged,
        injection_detected=len(flagged) > 0,
    )


def ensure_path_within_workspace(workspace_root: Path, requested_path: str) -> Path:
    """Strictly confine file access inside workspace_root and block secret dotfiles."""
    root = workspace_root.resolve()
    candidate = (root / requested_path).resolve()
    try:
        candidate.relative_to(root)
    except ValueError as exc:
        raise PermissionError(f"Path traversal blocked outside workspace: {requested_path}") from exc

    if candidate.name in SENSITIVE_BASENAMES or candidate.name.startswith(".env"):
        raise PermissionError(f"Access to sensitive credential file blocked: {candidate.name}")

    return candidate


def validate_upload_metadata(filename: str, size_bytes: int, max_mb: int = 25) -> tuple[bool, str]:
    safe_name = Path(filename).name
    if not safe_name or safe_name.startswith("."):
        return False, "Invalid or hidden filename."
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        return False, f"Unsupported file extension `{ext}`."
    if size_bytes <= 0:
        return False, "Empty file rejected."
    if size_bytes > max_mb * 1024 * 1024:
        return False, f"File exceeds {max_mb} MB upload limit."
    return True, "ok"


def check_physical_actuation_allowed(
    require_human_approval: bool = True,
    allow_physical_control: bool = False,
    human_approved: bool = False,
) -> tuple[bool, str]:
    if not allow_physical_control:
        return False, "Physical hardware actuation locked (ALLOW_PHYSICAL_HARDWARE_CONTROL=false)."
    if require_human_approval and not human_approved:
        return False, "Human-in-the-loop safety approval required before hardware command dispatch."
    return True, "Supervisory interlock satisfied."


def redact_secrets(text: str) -> str:
    patterns = [
        (r"sk-[A-Za-z0-9\-_]{16,}", "sk-[REDACTED]"),
        (r"hf_[A-Za-z0-9]{16,}", "hf_[REDACTED]"),
        (r"gsk_[A-Za-z0-9]{16,}", "gsk_[REDACTED]"),
        (r"ghp_[A-Za-z0-9]{16,}", "ghp_[REDACTED]"),
    ]
    out = text
    for pat, repl in patterns:
        out = re.sub(pat, repl, out)
    return out


class SlidingWindowRateLimiter:
    """Thread-safe / single-process sliding-window rate limiter per client key."""

    def __init__(self, max_requests: int = 60, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        bucket = self._hits[key]
        while bucket and (now - bucket[0]) > self.window_seconds:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            return False
        bucket.append(now)
        return True
