from __future__ import annotations

import json
from datetime import UTC, datetime

from sarisa.security.guards import redact_secrets


def export_verified_traces_jsonl(
    records: list[dict[str, object]],
    opted_in: bool = False,
) -> str:
    """
    Exports sanitized verified engineering runs into ShareGPT/SFT JSONL format.
    Enforces explicit user opt-in and secret scrubbing prior to serialization.
    """
    if not opted_in:
        raise PermissionError(
            "Dataset export requires explicit user opt-in (`opted_in=True`). No conversation data exported."
        )

    lines: list[str] = []
    for rec in records:
        prompt_str = redact_secrets(str(rec.get("prompt", "")))
        response_str = redact_secrets(str(rec.get("verified_response", "")))
        domain = str(rec.get("domain", "general"))
        payload = {
            "messages": [
                {"role": "system", "content": f"SarisaGPT verified engineering domain={domain}"},
                {"role": "user", "content": prompt_str},
                {"role": "assistant", "content": response_str},
            ],
            "metadata": {
                "domain": domain,
                "verified": bool(rec.get("verified", True)),
                "exported_at": datetime.now(UTC).isoformat(),
            },
        }
        lines.append(json.dumps(payload, ensure_ascii=False))
    return "\n".join(lines)
