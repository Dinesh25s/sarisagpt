from __future__ import annotations

from datetime import UTC, datetime
from functools import lru_cache
from uuid import uuid4

from pydantic import BaseModel, Field


class ProjectRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    name: str
    domain: str = "robotics"
    description: str = ""
    pinned_model: str | None = None
    default_mode: str = "auto"
    tags: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class ExperimentRecord(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid4()))
    project_id: str | None = None
    title: str
    category: str
    parameters: dict[str, object] = Field(default_factory=dict)
    metrics: dict[str, float | str | bool] = Field(default_factory=dict)
    status: str = "completed"
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class MemoryStore:
    """In-memory project and experiment store seeded cleanly without fabricated metrics."""

    def __init__(self) -> None:
        self.projects: dict[str, ProjectRecord] = {}
        self.experiments: dict[str, ExperimentRecord] = {}
        self._seed_initial_project()

    def _seed_initial_project(self) -> None:
        default_proj = ProjectRecord(
            id="sarisa-uas-precision-landing",
            name="SARISA Autonomous Drone Precision Landing",
            domain="aerial-robotics",
            description="AprilTag + IMU + Barometer EKF sensor fusion & ROS 2 / ArduPilot supervisory workspace.",
            default_mode="robotics_lab",
            tags=["ekf", "ros2", "uav", "precision-landing", "mavlink"],
        )
        self.projects[default_proj.id] = default_proj

    def list_projects(self) -> list[ProjectRecord]:
        return list(self.projects.values())

    def create_project(
        self,
        name: str,
        domain: str = "robotics",
        description: str = "",
        pinned_model: str | None = None,
        default_mode: str = "auto",
        tags: list[str] | None = None,
    ) -> ProjectRecord:
        rec = ProjectRecord(
            name=name,
            domain=domain,
            description=description,
            pinned_model=pinned_model,
            default_mode=default_mode,
            tags=tags or [],
        )
        self.projects[rec.id] = rec
        return rec

    def pin_model(self, project_id: str, model_id: str | None) -> ProjectRecord | None:
        proj = self.projects.get(project_id)
        if not proj:
            return None
        proj.pinned_model = model_id
        proj.updated_at = datetime.now(UTC)
        return proj

    def add_experiment(self, record: ExperimentRecord) -> ExperimentRecord:
        self.experiments[record.id] = record
        return record

    def list_experiments(self, project_id: str | None = None) -> list[ExperimentRecord]:
        items = list(self.experiments.values())
        if project_id:
            return [e for e in items if e.project_id == project_id]
        return items


@lru_cache
def get_memory_store() -> MemoryStore:
    return MemoryStore()
