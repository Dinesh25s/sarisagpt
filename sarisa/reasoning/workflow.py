from __future__ import annotations

import time
from collections.abc import Callable

from pydantic import BaseModel, Field

STEP_NAMES = [
    "Intent & Domain Classification",
    "Routing Mode Resolution",
    "Security & Injection Screen",
    "Workspace & Project Memory Hydration",
    "Literature & Knowledge Retrieval",
    "Hypothesis / Equation Formulation",
    "Tool & Code Synthesis",
    "Deterministic Verification",
    "Bounded Revision Loop",
    "Epistemic Grounding Pass",
    "Artifact & Chart Packaging",
    "Usage & Audit Commit",
]


class ReasoningStep(BaseModel):
    step_number: int
    name: str
    status: str  # pending | running | completed | skipped | failed | cancelled
    summary: str
    duration_ms: float = 0.0


class ReasoningTrace(BaseModel):
    steps: list[ReasoningStep] = Field(default_factory=list)
    iterations_used: int = 1
    max_iterations: int = 3
    cancelled: bool = False
    checkpoint_id: str | None = None
    total_duration_ms: float = 0.0


class WorkflowEngine:
    """Executes bounded 12-step observable reasoning summaries without exposing internal raw traces."""

    def __init__(self, max_iterations: int = 3, time_budget_sec: float = 30.0) -> None:
        self.max_iterations = max(1, min(max_iterations, 5))
        self.time_budget_sec = time_budget_sec

    def build_trace(
        self,
        step_summaries: dict[int, tuple[str, str]],
        iterations_used: int = 1,
        cancelled: bool = False,
        checkpoint_id: str | None = None,
    ) -> ReasoningTrace:
        t0 = time.perf_counter()
        steps: list[ReasoningStep] = []
        for idx, name in enumerate(STEP_NAMES, start=1):
            status, summary = step_summaries.get(idx, ("skipped", "Not required for this task."))
            steps.append(
                ReasoningStep(
                    step_number=idx,
                    name=name,
                    status="cancelled" if cancelled and status == "pending" else status,
                    summary=summary,
                    duration_ms=0.0,
                )
            )
        return ReasoningTrace(
            steps=steps,
            iterations_used=min(iterations_used, self.max_iterations),
            max_iterations=self.max_iterations,
            cancelled=cancelled,
            checkpoint_id=checkpoint_id,
            total_duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
        )

    def run_bounded_loop(
        self,
        verifier: Callable[[int], tuple[bool, str]],
    ) -> tuple[bool, int, list[str]]:
        notes: list[str] = []
        start = time.perf_counter()
        for iteration in range(1, self.max_iterations + 1):
            if (time.perf_counter() - start) > self.time_budget_sec:
                notes.append(f"Stopped at iteration {iteration} due to time budget cap.")
                return False, iteration, notes
            passed, message = verifier(iteration)
            notes.append(f"Iteration {iteration}: {message}")
            if passed:
                return True, iteration, notes
        return False, self.max_iterations, notes
