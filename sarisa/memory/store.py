from __future__ import annotations

from datetime import UTC, datetime
from functools import lru_cache
from typing import Any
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
    """In-memory + SQLite/PostgreSQL persisted project and experiment store seeded cleanly."""

    def __init__(self, repo: Any | None = None) -> None:
        self.projects: dict[str, ProjectRecord] = {}
        self.experiments: dict[str, ExperimentRecord] = {}
        self._repo: Any | None = None
        self._seed_initial_project()
        if repo is not None:
            self.attach_repo(repo)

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

    def attach_repo(self, repo: Any) -> None:
        self._repo = repo
        persisted = repo.list_projects()
        if not persisted:
            for p in self.projects.values():
                repo.save_project(
                    p.id,
                    p.name,
                    p.domain,
                    p.description,
                    p.pinned_model,
                    default_mode=p.default_mode,
                    tags=p.tags,
                )
        else:
            for row in persisted:
                rec = ProjectRecord(
                    id=str(row["id"]),
                    name=str(row["name"]),
                    domain=str(row.get("domain", "robotics")),
                    description=str(row.get("description", "")),
                    pinned_model=row.get("pinned_model"),
                    default_mode=str(row.get("default_mode", "auto")),
                    tags=list(row.get("tags") or []),
                )
                self.projects[rec.id] = rec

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
        if self._repo is not None:
            self._repo.save_project(
                rec.id,
                rec.name,
                rec.domain,
                rec.description,
                rec.pinned_model,
                default_mode=rec.default_mode,
                tags=rec.tags,
            )
        return rec

    def pin_model(self, project_id: str, model_id: str | None) -> ProjectRecord | None:
        proj = self.projects.get(project_id)
        if not proj:
            return None
        proj.pinned_model = model_id
        proj.updated_at = datetime.now(UTC)
        if self._repo is not None:
            self._repo.save_project(
                proj.id,
                proj.name,
                proj.domain,
                proj.description,
                proj.pinned_model,
                default_mode=proj.default_mode,
                tags=proj.tags,
            )
        return proj

    def add_experiment(self, record: ExperimentRecord) -> ExperimentRecord:
        self.experiments[record.id] = record
        if self._repo is not None:
            self._repo.save_experiment(
                record.id,
                record.title,
                record.category,
                record.parameters,
                record.metrics,
            )
        return record

    def list_experiments(self, project_id: str | None = None) -> list[ExperimentRecord]:
        items = list(self.experiments.values())
        if project_id:
            return [e for e in items if e.project_id == project_id]
        return items


@lru_cache
def get_memory_store() -> MemoryStore:
    return MemoryStore()
