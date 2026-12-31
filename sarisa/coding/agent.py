from __future__ import annotations

import ast
import difflib
import os
import subprocess
import time
from pathlib import Path

from pydantic import BaseModel, Field

from sarisa.security.guards import ensure_path_within_workspace, redact_secrets

SKIP_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    ".next",
    ".amplify",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
}

ALLOWED_SANDBOX_COMMANDS: dict[str, list[str]] = {
    "pytest": ["pytest", "-q"],
    "ruff": ["ruff", "check"],
    "mypy": ["mypy"],
    "git_status": ["git", "status", "--short"],
    "git_diff": ["git", "diff", "--stat"],
    "python_syntax": ["python3", "-m", "py_compile"],
    "gpp_syntax": ["g++", "-std=c++17", "-fsyntax-only"],
}


class WorkspaceFileNode(BaseModel):
    path: str
    size_bytes: int
    extension: str


class DiffPreview(BaseModel):
    path: str
    unified_diff: str
    added_lines: int
    removed_lines: int


class SandboxExecResult(BaseModel):
    command_key: str
    exit_code: int
    passed: bool
    stdout: str
    stderr: str
    duration_ms: float


class CodeWorkspaceAgent:
    """Path-jailed codebase exploration, diff generation, AST verification & bounded sandbox runner."""

    def __init__(self, workspace_root: Path, timeout_sec: int = 15) -> None:
        self.workspace_root = workspace_root.resolve()
        self.timeout_sec = max(2, min(timeout_sec, 60))

    def list_files(self, max_files: int = 200) -> list[WorkspaceFileNode]:
        items: list[WorkspaceFileNode] = []
        for root, dirs, files in os.walk(self.workspace_root):
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith(".env"))
            for fname in sorted(files):
                if fname.startswith(".env"):
                    continue
                full = Path(root) / fname
                try:
                    rel = full.relative_to(self.workspace_root).as_posix()
                    items.append(
                        WorkspaceFileNode(
                            path=rel,
                            size_bytes=full.stat().st_size,
                            extension=full.suffix.lower(),
                        )
                    )
                except OSError:
                    continue
                if len(items) >= max_files:
                    return items
        return items

    def read_file(self, relative_path: str, max_chars: int = 40_000) -> str:
        target = ensure_path_within_workspace(self.workspace_root, relative_path)
        if not target.is_file():
            raise FileNotFoundError(f"File not found: {relative_path}")
        return target.read_text(encoding="utf-8", errors="replace")[:max_chars]

    def preview_diff(self, relative_path: str, new_content: str) -> DiffPreview:
        target = ensure_path_within_workspace(self.workspace_root, relative_path)
        old_lines = (
            target.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
            if target.exists()
            else []
        )
        new_lines = new_content.splitlines(keepends=True)
        diff_iter = difflib.unified_diff(
            old_lines,
            new_lines,
            fromfile=f"a/{relative_path}",
            tofile=f"b/{relative_path}",
        )
        diff_text = "".join(diff_iter)
        added = sum(1 for ln in diff_text.splitlines() if ln.startswith("+") and not ln.startswith("+++"))
        removed = sum(1 for ln in diff_text.splitlines() if ln.startswith("-") and not ln.startswith("---"))
        return DiffPreview(
            path=relative_path,
            unified_diff=diff_text,
            added_lines=added,
            removed_lines=removed,
        )

    def write_file(self, relative_path: str, content: str) -> DiffPreview:
        preview = self.preview_diff(relative_path, content)
        target = ensure_path_within_workspace(self.workspace_root, relative_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        return preview

    def check_python_ast(self, code: str) -> tuple[bool, str]:
        try:
            ast.parse(code)
            return True, "Valid Python AST."
        except SyntaxError as exc:
            return False, f"SyntaxError line {exc.lineno}: {exc.msg}"

    def run_sandbox_command(
        self,
        command_key: str,
        target_arg: str | None = None,
    ) -> SandboxExecResult:
        if command_key not in ALLOWED_SANDBOX_COMMANDS:
            raise PermissionError(f"Sandbox command `{command_key}` is not in allowlist.")

        base_cmd = list(ALLOWED_SANDBOX_COMMANDS[command_key])
        if target_arg:
            safe_target = ensure_path_within_workspace(self.workspace_root, target_arg)
            rel_arg = safe_target.relative_to(self.workspace_root).as_posix()
            base_cmd.append(rel_arg)

        # Strip secrets from subprocess environment
        safe_env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": "/tmp",
            "LANG": "C.UTF-8",
        }
        # Prefer .venv binaries if tool lives inside workspace .venv
        venv_bin = self.workspace_root / ".venv" / "bin"
        if venv_bin.is_dir():
            safe_env["PATH"] = f"{venv_bin}:{safe_env['PATH']}"

        t0 = time.perf_counter()
        try:
            proc = subprocess.run(
                base_cmd,
                cwd=self.workspace_root,
                env=safe_env,
                capture_output=True,
                text=True,
                timeout=self.timeout_sec,
                check=False,
            )
            return SandboxExecResult(
                command_key=command_key,
                exit_code=proc.returncode,
                passed=proc.returncode == 0,
                stdout=redact_secrets(proc.stdout)[-8000:],
                stderr=redact_secrets(proc.stderr)[-4000:],
                duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            )
        except subprocess.TimeoutExpired:
            return SandboxExecResult(
                command_key=command_key,
                exit_code=124,
                passed=False,
                stdout="",
                stderr=f"Command `{command_key}` timed out after {self.timeout_sec}s.",
                duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            )


class ImplementationPlanItem(BaseModel):
    step: str
    files: list[str] = Field(default_factory=list)
    verification: str
