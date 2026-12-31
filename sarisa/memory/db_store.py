from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, delete, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from infrastructure.db.models import (
    Base,
    DocumentChunkORM,
    DocumentORM,
    ExperimentORM,
    ProjectORM,
    UsageLedgerORM,
)
from sarisa.knowledge.rag import DocumentChunk, DocumentRecord


def _normalize_sync_db_url(raw_url: str) -> str:
    if raw_url.startswith("postgresql+asyncpg://"):
        # Use local SQLite fallback cleanly if asyncpg URL configured without sync psycopg driver installed
        try:
            import psycopg2  # noqa: F401
            return raw_url.replace("postgresql+asyncpg://", "postgresql+psycopg2://", 1)
        except ImportError:
            return "sqlite:///./sarisagpt_lab.db"
    return raw_url


class DatabaseRepository:
    """SQLAlchemy persistence layer backed cleanly by PostgreSQL (pgvector) or local SQLite."""

    def __init__(self, db_url: str | None = None) -> None:
        raw = db_url or os.getenv("DATABASE_URL", "sqlite:///./sarisagpt_lab.db")
        self.db_url = _normalize_sync_db_url(raw)
        connect_args = {"check_same_thread": False} if self.db_url.startswith("sqlite") else {}
        self.engine: Engine = create_engine(self.db_url, future=True, connect_args=connect_args)
        Base.metadata.create_all(self.engine)
        self.SessionLocal = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)

    def ping(self) -> bool:
        try:
            with self.engine.connect() as conn:
                conn.exec_driver_sql("SELECT 1")
            return True
        except Exception:
            return False

    def save_document_and_chunks(
        self,
        doc: DocumentRecord,
        chunks: list[DocumentChunk],
    ) -> None:
        with self.SessionLocal() as session:
            session.merge(
                DocumentORM(
                    id=doc.doc_id,
                    project_id=None,
                    collection_name=doc.collection,
                    filename=doc.filename,
                    sha256_hash=doc.sha256_hash,
                    version=doc.version,
                    created_at=doc.created_at,
                )
            )
            for idx, c in enumerate(chunks):
                session.merge(
                    DocumentChunkORM(
                        id=c.chunk_id,
                        document_id=doc.doc_id,
                        page_number=c.page,
                        chunk_index=idx,
                        content=c.text,
                        embedding_json=[],
                    )
                )
            session.commit()

    def load_documents(self) -> list[dict[str, Any]]:
        with self.SessionLocal() as session:
            rows = session.scalars(select(DocumentORM)).all()
            return [
                {
                    "doc_id": r.id,
                    "filename": r.filename,
                    "collection": r.collection_name,
                    "sha256_hash": r.sha256_hash,
                    "version": r.version,
                    "created_at": r.created_at,
                }
                for r in rows
            ]

    def load_chunks(self) -> list[dict[str, Any]]:
        with self.SessionLocal() as session:
            stmt = select(DocumentChunkORM, DocumentORM).join(
                DocumentORM, DocumentChunkORM.document_id == DocumentORM.id
            )
            rows = session.execute(stmt).all()
            return [
                {
                    "chunk_id": chunk_orm.id,
                    "doc_id": chunk_orm.document_id,
                    "filename": doc_orm.filename,
                    "collection": doc_orm.collection_name,
                    "page": chunk_orm.page_number,
                    "version": doc_orm.version,
                    "chunk_index": chunk_orm.chunk_index,
                    "text": chunk_orm.content,
                }
                for chunk_orm, doc_orm in rows
            ]

    def delete_document(self, doc_id: str) -> bool:
        with self.SessionLocal() as session:
            existing = session.get(DocumentORM, doc_id)
            if existing is None:
                return False
            session.execute(delete(DocumentChunkORM).where(DocumentChunkORM.document_id == doc_id))
            session.execute(delete(DocumentORM).where(DocumentORM.id == doc_id))
            session.commit()
            return True

    def record_usage_row(
        self,
        model_id: str,
        provider: str,
        prompt_tokens: int,
        completion_tokens: int,
        cached_tokens: int,
        cost_usd: float,
        cost_inr: float,
        latency_ms: float,
    ) -> None:
        with self.SessionLocal() as session:
            session.add(
                UsageLedgerORM(
                    model_id=model_id,
                    provider=provider,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    cached_tokens=cached_tokens,
                    cost_usd=cost_usd,
                    cost_inr=cost_inr,
                    latency_ms=latency_ms,
                )
            )
            session.commit()

    def load_usage_rows(self) -> list[dict[str, Any]]:
        with self.SessionLocal() as session:
            rows = session.scalars(select(UsageLedgerORM)).all()
            return [
                {
                    "timestamp": r.created_at,
                    "model_id": r.model_id,
                    "provider": r.provider,
                    "prompt_tokens": r.prompt_tokens,
                    "completion_tokens": r.completion_tokens,
                    "cached_tokens": r.cached_tokens,
                    "cost_usd": r.cost_usd,
                    "cost_inr": r.cost_inr,
                    "latency_ms": r.latency_ms,
                }
                for r in rows
            ]

    def save_project(
        self,
        project_id: str,
        name: str,
        domain: str,
        description: str,
        pinned_model: str | None,
        default_mode: str = "auto",
        tags: list[str] | None = None,
    ) -> None:
        with self.SessionLocal() as session:
            session.merge(
                ProjectORM(
                    id=project_id,
                    name=name,
                    domain=domain,
                    description=description,
                    pinned_model=pinned_model,
                    default_mode=default_mode,
                    tags=tags or [],
                )
            )
            session.commit()

    def list_projects(self) -> list[dict[str, Any]]:
        with self.SessionLocal() as session:
            rows = session.scalars(select(ProjectORM)).all()
            return [
                {
                    "id": p.id,
                    "name": p.name,
                    "domain": p.domain,
                    "description": p.description,
                    "pinned_model": p.pinned_model,
                    "default_mode": p.default_mode,
                    "tags": p.tags or [],
                    "created_at": p.created_at,
                    "updated_at": p.updated_at,
                }
                for p in rows
            ]

    def save_experiment(
        self,
        exp_id: str,
        title: str,
        category: str,
        parameters: dict[str, Any],
        metrics: dict[str, Any],
    ) -> None:
        with self.SessionLocal() as session:
            session.merge(
                ExperimentORM(
                    id=exp_id,
                    title=title,
                    category=category,
                    parameters=parameters,
                    metrics=metrics,
                )
            )
            session.commit()

    def backup_sqlite_to(self, destination: Path) -> Path:
        if not self.db_url.startswith("sqlite"):
            raise RuntimeError("SQLite snapshot backup helper requires a sqlite:/// URL; use pg_dump for PostgreSQL.")
        src_path = Path(self.db_url.replace("sqlite:///", "", 1))
        destination.parent.mkdir(parents=True, exist_ok=True)
        import sqlite3

        with sqlite3.connect(src_path) as src_conn, sqlite3.connect(destination) as dst_conn:
            src_conn.backup(dst_conn)
        return destination


@lru_cache
def get_db_repository() -> DatabaseRepository:
    return DatabaseRepository()
