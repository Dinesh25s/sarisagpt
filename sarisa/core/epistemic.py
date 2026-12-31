from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, Field


class EpistemicStatus(StrEnum):
    UNKNOWN = "unknown"
    PEER_REVIEWED = "peer_reviewed"
    PREPRINT = "preprint"
    DETERMINISTIC_COMPUTATION = "deterministic_computation"
    EXECUTED_SIMULATION = "executed_simulation"
    ESTABLISHED_KNOWLEDGE = "established_knowledge"
    EXPERIMENTAL_EVIDENCE = "experimental_evidence"
    UNVERIFIED_HYPOTHESIS = "unverified_hypothesis"
    UNVERIFIED_ASSUMPTION = "unverified_assumption"


class TaggedClaim(BaseModel):
    statement: str
    status: EpistemicStatus
    source: str | None = None
    confidence_note: str = Field(
        default="",
        description="Plain-language explanation of verification basis or boundary assumptions.",
    )
