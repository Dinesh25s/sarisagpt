from __future__ import annotations

import ast
import contextlib
import difflib
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable
from pathlib import Path

from pydantic import BaseModel, Field

from sarisa.security.guards import ensure_path_within_workspace, redact_secrets

try:
    import resource
except ImportError:  # pragma: no cover - non-POSIX fallback
    resource = None  # type: ignore[assignment]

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
    "workspace_sandbox",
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

SAFE_BRANCH_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._/-]{1,78}$")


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
    rlimits_applied: bool = False


class ImplementationPlanItem(BaseModel):
    step: str
    files: list[str] = Field(default_factory=list)
    verification: str


class AgentLoopStep(BaseModel):
    iteration: int
    stage: str
    status: str
    detail: str


class AgentLoopResult(BaseModel):
    goal: str
    target_path: str
    iterations_used: int
    max_iterations: int
    final_passed: bool
    budget_exhausted: bool
    stages: list[AgentLoopStep] = Field(default_factory=list)
    diff_preview: DiffPreview | None = None
    last_exec: SandboxExecResult | None = None
    review_summary: str


class CodeWorkspaceAgent:
    """Path-jailed codebase exploration, diff generation, AST verification, git gates & bounded sandbox runner."""

    def __init__(self, workspace_root: Path, timeout_sec: int = 15, max_mem_mb: int = 3072) -> None:
        self.workspace_root = workspace_root.resolve()
        self.timeout_sec = max(2, min(timeout_sec, 60))
        self.max_mem_mb = max(256, min(max_mem_mb, 8192))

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

    def _build_preexec(self) -> Callable[[], None] | None:
        if resource is None:
            return None
        cpu_lim = self.timeout_sec
        mem_bytes = self.max_mem_mb * 1024 * 1024
        fsize_bytes = 50 * 1024 * 1024

        def _apply_limits() -> None:
            resource.setrlimit(resource.RLIMIT_CPU, (cpu_lim, cpu_lim))
            resource.setrlimit(resource.RLIMIT_FSIZE, (fsize_bytes, fsize_bytes))
            resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
            with contextlib.suppress(ValueError, OSError):
                resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))

        return _apply_limits

    def run_sandbox_command(
        self,
        command_key: str,
        target_arg: str | None = None,
        isolated_snapshot: bool = False,
    ) -> SandboxExecResult:
        if command_key not in ALLOWED_SANDBOX_COMMANDS:
            raise PermissionError(f"Sandbox command `{command_key}` is not in allowlist.")

        base_cmd = list(ALLOWED_SANDBOX_COMMANDS[command_key])
        if target_arg:
            safe_target = ensure_path_within_workspace(self.workspace_root, target_arg)
            rel_arg = safe_target.relative_to(self.workspace_root).as_posix()
            base_cmd.append(rel_arg)

        # Explicitly construct minimal secret-free environment
        base_path = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
        venv_bin = self.workspace_root / ".venv" / "bin"
        project_venv = Path.cwd() / ".venv" / "bin"
        exec_bin = Path(sys.executable).parent
        repo_venv = Path(__file__).resolve().parents[2] / ".venv" / "bin"
        path_parts = [base_path]
        for candidate_bin in (project_venv, venv_bin, exec_bin, repo_venv):
            if candidate_bin.is_dir() and str(candidate_bin) not in path_parts:
                path_parts.insert(0, str(candidate_bin))

        safe_env = {
            "PATH": ":".join(path_parts),
            "HOME": "/tmp",
            "LANG": "C.UTF-8",
            "PYTHONDONTWRITEBYTECODE": "1",
        }

        preexec = self._build_preexec()
        t0 = time.perf_counter()

        def _exec_in(run_root: Path) -> SandboxExecResult:
            try:
                proc = subprocess.run(
                    base_cmd,
                    cwd=run_root,
                    env=safe_env,
                    capture_output=True,
                    text=True,
                    timeout=self.timeout_sec,
                    preexec_fn=preexec,
                    start_new_session=True,
                    check=False,
                )
                return SandboxExecResult(
                    command_key=command_key,
                    exit_code=proc.returncode,
                    passed=proc.returncode == 0,
                    stdout=redact_secrets(proc.stdout)[-8000:],
                    stderr=redact_secrets(proc.stderr)[-4000:],
                    duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
                    rlimits_applied=preexec is not None,
                )
            except subprocess.TimeoutExpired:
                return SandboxExecResult(
                    command_key=command_key,
                    exit_code=124,
                    passed=False,
                    stdout="",
                    stderr=f"Command `{command_key}` timed out after {self.timeout_sec}s.",
                    duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
                    rlimits_applied=preexec is not None,
                )

        if not isolated_snapshot:
            return _exec_in(self.workspace_root)

        ignore = shutil.ignore_patterns(*SKIP_DIRS, ".env*")
        with tempfile.TemporaryDirectory(prefix="sarisa_sandbox_") as tmp_dir:
            snap_root = Path(tmp_dir) / "repo"
            shutil.copytree(self.workspace_root, snap_root, ignore=ignore, dirs_exist_ok=True)
            return _exec_in(snap_root)

    def git_inspect(self) -> dict[str, object]:
        """Inspect current git branch, clean/dirty status, and recent commits read-only."""
        def _run_git(args: list[str]) -> tuple[int, str]:
            proc = subprocess.run(
                ["git", *args],
                cwd=self.workspace_root,
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            return proc.returncode, redact_secrets((proc.stdout or proc.stderr).strip())

        rc_br, branch = _run_git(["rev-parse", "--abbrev-ref", "HEAD"])
        _, status = _run_git(["status", "--short"])
        _, log_out = _run_git(["log", "-n", "5", "--oneline"])
        return {
            "is_git_repo": rc_br == 0,
            "branch": branch if rc_br == 0 else "unknown",
            "status_lines": [ln for ln in status.splitlines() if ln.strip()],
            "recent_commits": [ln for ln in log_out.splitlines() if ln.strip()],
        }

    def prepare_git_branch(
        self,
        branch_name: str,
        require_human_approval: bool = True,
        human_approved: bool = False,
    ) -> dict[str, object]:
        if not SAFE_BRANCH_RE.match(branch_name) or ".." in branch_name:
            raise PermissionError(f"Unsafe or invalid git branch name: {branch_name!r}")
        if require_human_approval and not human_approved:
            raise PermissionError("Human approval is required prior to creating/switching git branches.")
        proc = subprocess.run(
            ["git", "checkout", "-B", branch_name],
            cwd=self.workspace_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        return {
            "branch": branch_name,
            "created": proc.returncode == 0,
            "output": redact_secrets((proc.stdout or proc.stderr).strip()),
        }

    def prepare_git_commit(
        self,
        message: str,
        paths: list[str],
        require_human_approval: bool = True,
        human_approved: bool = False,
    ) -> dict[str, object]:
        if not paths:
            raise ValueError("At least one workspace path is required to stage for commit.")
        if require_human_approval and not human_approved:
            raise PermissionError("Human approval is required prior to committing git changes.")
        safe_rels: list[str] = []
        for p in paths:
            safe_p = ensure_path_within_workspace(self.workspace_root, p)
            safe_rels.append(safe_p.relative_to(self.workspace_root).as_posix())
        clean_msg = re.sub(r"\s+", " ", message).strip()[:200]
        if not clean_msg:
            raise ValueError("Non-empty commit message is required.")

        add_proc = subprocess.run(
            ["git", "add", "--", *safe_rels],
            cwd=self.workspace_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if add_proc.returncode != 0:
            return {"committed": False, "error": redact_secrets(add_proc.stderr)}
        c_proc = subprocess.run(
            ["git", "commit", "-m", clean_msg],
            cwd=self.workspace_root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        return {
            "committed": c_proc.returncode == 0,
            "message": clean_msg,
            "files": safe_rels,
            "output": redact_secrets((c_proc.stdout or c_proc.stderr).strip()),
        }


class CodingTaskRunner:
    """Bounded inspect -> plan -> edit -> test -> diagnose -> retry -> review agent loop."""

    def __init__(
        self,
        agent: CodeWorkspaceAgent,
        max_iterations: int = 3,
        max_budget_sec: float = 45.0,
    ) -> None:
        self.agent = agent
        self.max_iterations = max(1, min(5, max_iterations))
        self.max_budget_sec = max(5.0, min(120.0, max_budget_sec))

    def run_loop(
        self,
        goal: str,
        target_path: str,
        revisions: list[str] | Callable[[int, str], str],
        command_key: str = "pytest",
        target_arg: str | None = None,
    ) -> AgentLoopResult:
        stages: list[AgentLoopStep] = []
        t_start = time.perf_counter()

        # 1. Inspect
        files = self.agent.list_files(max_files=50)
        stages.append(
            AgentLoopStep(
                iteration=0,
                stage="inspect",
                status="ok",
                detail=f"Enumerated {len(files)} workspace files; targeting `{target_path}`.",
            )
        )

        # 2. Plan
        stages.append(
            AgentLoopStep(
                iteration=0,
                stage="plan",
                status="ok",
                detail=f"Goal: {goal[:120]}. Verify via sandbox `{command_key}` within <= {self.max_iterations} iterations.",
            )
        )

        last_diag = ""
        last_exec: SandboxExecResult | None = None
        last_diff: DiffPreview | None = None
        final_passed = False
        budget_exhausted = False
        iterations_used = 0

        for it in range(1, self.max_iterations + 1):
            if time.perf_counter() - t_start > self.max_budget_sec:
                budget_exhausted = True
                stages.append(
                    AgentLoopStep(
                        iteration=it,
                        stage="budget_guard",
                        status="halted",
                        detail=f"Total time budget {self.max_budget_sec}s exceeded.",
                    )
                )
                break

            iterations_used = it
            if callable(revisions):
                candidate = revisions(it, last_diag)
            else:
                idx = min(it - 1, len(revisions) - 1)
                candidate = revisions[idx] if revisions else ""

            # 3. Edit
            last_diff = self.agent.write_file(target_path, candidate)
            stages.append(
                AgentLoopStep(
                    iteration=it,
                    stage="edit",
                    status="ok",
                    detail=f"Applied edit to `{target_path}` (+{last_diff.added_lines}/-{last_diff.removed_lines} lines).",
                )
            )

            # 4. Test
            if target_path.endswith(".py"):
                ast_ok, ast_msg = self.agent.check_python_ast(candidate)
                if not ast_ok:
                    last_diag = ast_msg
                    stages.append(
                        AgentLoopStep(iteration=it, stage="test", status="failed", detail=ast_msg)
                    )
                    if it < self.max_iterations:
                        stages.append(
                            AgentLoopStep(
                                iteration=it,
                                stage="diagnose",
                                status="retry",
                                detail=f"AST check failed for retry {it + 1}: {ast_msg}",
                            )
                        )
                    else:
                        budget_exhausted = True
                    continue

            exec_target = target_arg if target_arg is not None else (target_path if command_key == "python_syntax" else None)
            last_exec = self.agent.run_sandbox_command(command_key, exec_target)
            if last_exec.passed:
                final_passed = True
                stages.append(
                    AgentLoopStep(
                        iteration=it,
                        stage="test",
                        status="passed",
                        detail=f"`{command_key}` passed in {last_exec.duration_ms}ms.",
                    )
                )
                break

            last_diag = (last_exec.stderr or last_exec.stdout).strip()[:400]
            stages.append(
                AgentLoopStep(
                    iteration=it,
                    stage="test",
                    status="failed",
                    detail=f"Exit code {last_exec.exit_code}: {last_diag[:180]}",
                )
            )
            if it < self.max_iterations:
                stages.append(
                    AgentLoopStep(
                        iteration=it,
                        stage="diagnose",
                        status="retry",
                        detail=f"Diagnosed failure for retry {it + 1}: {last_diag[:160]}",
                    )
                )
            else:
                budget_exhausted = True

        # 5. Review
        review_summary = (
            f"VERIFIED PASS after {iterations_used} iteration(s) via `{command_key}`."
            if final_passed
            else f"UNRESOLVED after {iterations_used} iteration(s); requires human review ({last_diag[:140]})."
        )
        stages.append(
            AgentLoopStep(
                iteration=iterations_used,
                stage="review",
                status="passed" if final_passed else "failed",
                detail=review_summary,
            )
        )

        return AgentLoopResult(
            goal=goal,
            target_path=target_path,
            iterations_used=iterations_used,
            max_iterations=self.max_iterations,
            final_passed=final_passed,
            budget_exhausted=budget_exhausted and not final_passed,
            stages=stages,
            diff_preview=last_diff,
            last_exec=last_exec,
            review_summary=review_summary,
        )
