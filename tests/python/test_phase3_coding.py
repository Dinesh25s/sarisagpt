import subprocess
from pathlib import Path

import pytest

from sarisa.coding.agent import CodeWorkspaceAgent, CodingTaskRunner


def test_code_agent_diff_write_and_path_jail(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Ensure secret tokens are scrubbed and never leaked into subprocess environment
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-super-secret-value")
    agent = CodeWorkspaceAgent(workspace_root=tmp_path, timeout_sec=10)
    diff = agent.write_file("src/node.py", "def add(a: int, b: int) -> int:\n    return a + b\n")
    assert diff.added_lines == 2
    assert "src/node.py" in diff.unified_diff

    assert agent.read_file("src/node.py").startswith("def add")
    files = agent.list_files()
    assert any(f.path == "src/node.py" for f in files)

    ok_ast, _ = agent.check_python_ast("x = 1 + 2\n")
    assert ok_ast is True
    bad_ast, err = agent.check_python_ast("def broken(:\n")
    assert bad_ast is False
    assert "SyntaxError" in err

    # Must block path escape, .env files & disallowed command
    with pytest.raises(PermissionError):
        agent.read_file("../../etc/passwd")
    with pytest.raises(PermissionError):
        agent.read_file(".env.production")
    with pytest.raises(PermissionError):
        agent.run_sandbox_command("rm_rf_everything")

    # Write executable pytest suite inside sandbox that verifies add() & checks secret isn't in env
    agent.write_file(
        "test_node.py",
        "import os\nfrom src.node import add\ndef test_add_and_no_secret():\n    assert add(2, 3) == 5\n    assert 'OPENROUTER_API_KEY' not in os.environ\n",
    )
    res_syn = agent.run_sandbox_command("python_syntax", "src/node.py")
    assert res_syn.passed is True
    assert res_syn.rlimits_applied is True

    res_py = agent.run_sandbox_command("pytest")
    assert res_py.passed is True
    assert res_py.exit_code == 0


def test_coding_task_runner_diagnoses_retries_and_passes(tmp_path: Path) -> None:
    agent = CodeWorkspaceAgent(workspace_root=tmp_path, timeout_sec=12)
    agent.write_file(
        "test_calc.py",
        "from calc import mul\ndef test_mul():\n    assert mul(3, 4) == 12\n",
    )
    runner = CodingTaskRunner(agent, max_iterations=3, max_budget_sec=30.0)
    result = runner.run_loop(
        goal="Fix mul(a, b) so test_calc.py passes",
        target_path="calc.py",
        revisions=[
            "def mul(a: int, b: int) -> int:\n    return a + b\n",  # buggy 1st attempt
            "def mul(a: int, b: int) -> int:\n    return a * b\n",  # fixed 2nd attempt
        ],
        command_key="pytest",
    )
    assert result.final_passed is True
    assert result.iterations_used == 2
    assert result.budget_exhausted is False
    stage_names = [s.stage for s in result.stages]
    assert "inspect" in stage_names
    assert "plan" in stage_names
    assert "diagnose" in stage_names
    assert "review" in stage_names

    # Budget cap halts cleanly when code remains broken
    failing = runner.run_loop(
        goal="Impossible syntax test",
        target_path="broken.py",
        revisions=["def bad(:\n"],
        command_key="python_syntax",
    )
    assert failing.final_passed is False
    assert failing.budget_exhausted is True


def test_git_branch_and_commit_require_human_approval(tmp_path: Path) -> None:
    subprocess.run(["git", "init"], cwd=tmp_path, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@sarisarobotics.example"], cwd=tmp_path, check=True)
    subprocess.run(["git", "config", "user.name", "Sarisa Test"], cwd=tmp_path, check=True)

    agent = CodeWorkspaceAgent(workspace_root=tmp_path, timeout_sec=10)
    agent.write_file("README.md", "# Sandbox\n")

    with pytest.raises(PermissionError):
        agent.prepare_git_branch("-rf", human_approved=True)  # unsafe flag injection blocked
    with pytest.raises(PermissionError):
        agent.prepare_git_branch("feat/test", require_human_approval=True, human_approved=False)
    with pytest.raises(PermissionError):
        agent.prepare_git_commit("init", ["README.md"], require_human_approval=True, human_approved=False)

    branch_res = agent.prepare_git_branch("feat/test", human_approved=True)
    assert branch_res["created"] is True
    commit_res = agent.prepare_git_commit("Add README", ["README.md"], human_approved=True)
    assert commit_res["committed"] is True
    inspected = agent.git_inspect()
    assert inspected["branch"] == "feat/test"
    assert len(inspected["recent_commits"]) == 1  # type: ignore[arg-type]
