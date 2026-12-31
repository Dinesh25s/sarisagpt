"""Sarisa Research Engine querying arXiv, OpenAlex, Crossref, and Semantic Scholar."""

from sarisa.research.engine import (
    ContradictionSignal,
    EpistemicBreakdown,
    PaperCandidate,
    ResearchEngine,
    ResearchReport,
    detect_contradictions,
    format_bibtex,
    plan_research_queries,
    reconstruct_openalex_abstract,
)

__all__ = [
    "ContradictionSignal",
    "EpistemicBreakdown",
    "PaperCandidate",
    "ResearchEngine",
    "ResearchReport",
    "detect_contradictions",
    "format_bibtex",
    "plan_research_queries",
    "reconstruct_openalex_abstract",
]
