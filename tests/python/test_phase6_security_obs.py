from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api import main as api_main
from sarisa.knowledge.rag import KnowledgeIndex
from sarisa.memory.db_store import DatabaseRepository
from scripts.backup_restore_db import (
    backup_sqlite_database,
    restore_sqlite_database,
    verify_sqlite_integrity,
)


def test_health_ready_metrics_and_request_id() -> None:
    client = TestClient(api_main.app)
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["actuation_locked"] is True
    assert "X-Request-ID" in h.headers

    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json()["ready"] is True
    assert r.json()["database_connected"] is True

    m = client.get("/metrics")
    assert m.status_code == 200
    assert "documents_indexed" in m.json()
    assert "usage" in m.json()


def test_internal_api_key_and_rate_limiter(monkeypatch: pytest.MonkeyPatch) -> None:
    client = TestClient(api_main.app)
    monkeypatch.setattr(api_main.settings, "internal_api_key", "sarisa-secret-internal-token")

    # /health and /ready remain exempt for platform load balancers
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200

    # Protected routes reject missing/wrong key
    unauth = client.get("/v1/models")
    assert unauth.status_code == 401

    wrong = client.get("/v1/models", headers={"x-sarisa-internal-key": "wrong"})
    assert wrong.status_code == 401

    ok = client.get("/v1/models", headers={"x-sarisa-internal-key": "sarisa-secret-internal-token"})
    assert ok.status_code == 200

    monkeypatch.setattr(api_main.settings, "internal_api_key", None)
    # Test sliding-window rate limiter 429 behavior
    orig_max = api_main.rate_limiter.max_requests
    api_main.rate_limiter.max_requests = 2
    api_main.rate_limiter._hits.clear()
    try:
        assert client.get("/v1/models").status_code == 200
        assert client.get("/v1/models").status_code == 200
        throttled = client.get("/v1/models")
        assert throttled.status_code == 429
        assert throttled.headers.get("Retry-After") == "60"
    finally:
        api_main.rate_limiter.max_requests = orig_max
        api_main.rate_limiter._hits.clear()


def test_sqlite_backup_and_restore_roundtrip(tmp_path: Path) -> None:
    src_db = tmp_path / "primary.db"
    src_url = f"sqlite:///{src_db}"
    repo = DatabaseRepository(db_url=src_url)
    idx = KnowledgeIndex(repo=repo)
    doc, _ = idx.ingest_pages("mission_brief.md", [(1, "Target coordinates ENU (3.0, 2.0, 0.0).")], collection="uav")

    backup_dir = tmp_path / "backups"
    snap = backup_sqlite_database(src_url, backup_dir)
    assert snap.is_file()
    assert verify_sqlite_integrity(snap) is True

    restored_db = tmp_path / "restored.db"
    restored_url = f"sqlite:///{restored_db}"
    restore_sqlite_database(snap, restored_url)

    restored_repo = DatabaseRepository(db_url=restored_url)
    restored_idx = KnowledgeIndex(repo=restored_repo)
    assert doc.doc_id in restored_idx.documents
    hits = restored_idx.search("Target coordinates ENU", collection="uav")
    assert len(hits) == 1
