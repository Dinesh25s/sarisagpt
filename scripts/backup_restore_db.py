#!/usr/bin/env python3
"""Backup, integrity-check, and restore utility for SarisaGPT persistent storage."""

from __future__ import annotations

import argparse
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path


def _sqlite_path_from_url(db_url: str) -> Path:
    if db_url.startswith("sqlite:///"):
        return Path(db_url.replace("sqlite:///", "", 1)).resolve()
    raise ValueError(f"Expected sqlite:/// URL for offline file snapshot, got: {db_url}")


def backup_sqlite_database(db_url: str, output_dir: Path) -> Path:
    """Create a consistent hot backup using SQLite online backup API and verify PRAGMA integrity_check."""
    src = _sqlite_path_from_url(db_url)
    if not src.is_file():
        raise FileNotFoundError(f"Source database file not found: {src}")
    output_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    dest = output_dir / f"sarisagpt_backup_{ts}.db"

    with sqlite3.connect(src) as src_conn, sqlite3.connect(dest) as dst_conn:
        src_conn.backup(dst_conn)

    if not verify_sqlite_integrity(dest):
        raise RuntimeError(f"Integrity verification failed for backup: {dest}")
    return dest


def verify_sqlite_integrity(db_path: Path) -> bool:
    with sqlite3.connect(db_path) as conn:
        res = conn.execute("PRAGMA integrity_check;").fetchone()
    return bool(res and res[0] == "ok")


def restore_sqlite_database(backup_path: Path, target_db_url: str) -> Path:
    """Restore verified SQLite snapshot atomically to target_db_url."""
    if not backup_path.is_file():
        raise FileNotFoundError(f"Backup file not found: {backup_path}")
    if not verify_sqlite_integrity(backup_path):
        raise RuntimeError(f"Refusing to restore corrupted backup: {backup_path}")

    dest = _sqlite_path_from_url(target_db_url)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(backup_path) as src_conn, sqlite3.connect(dest) as dst_conn:
        src_conn.backup(dst_conn)
    if not verify_sqlite_integrity(dest):
        raise RuntimeError("Restored database failed integrity verification.")
    return dest


def main() -> int:
    parser = argparse.ArgumentParser(description="SarisaGPT SQLite backup & restore utility")
    parser.add_argument("action", choices=["backup", "restore", "verify"])
    parser.add_argument("--db-url", default=os.getenv("DATABASE_URL", "sqlite:///./sarisagpt_lab.db"))
    parser.add_argument("--output-dir", default="./artifacts/backups")
    parser.add_argument("--backup-file", default="")
    args = parser.parse_args()

    if args.action == "backup":
        out = backup_sqlite_database(args.db_url, Path(args.output_dir))
        print(f"BACKUP_OK:{out}")
        return 0
    if args.action == "verify":
        ok = verify_sqlite_integrity(Path(args.backup_file))
        print(f"INTEGRITY_OK:{ok}")
        return 0 if ok else 1
    out = restore_sqlite_database(Path(args.backup_file), args.db_url)
    print(f"RESTORE_OK:{out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
