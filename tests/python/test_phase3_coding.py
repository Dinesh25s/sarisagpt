from pathlib import Path

import pytest

from sarisa.coding.agent import CodeWorkspaceAgent


def test_code_agent_diff_write_and_path_jail(tmp_path: Path) -> None:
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

    # Must block path escape & disallowed command
    with pytest.raises(PermissionError):
        agent.read_file("../../etc/passwd")
    with pytest.raises(PermissionError):
        agent.run_sandbox_command("rm_rf_everything")

    # Test real python syntax compile command inside sandbox
    res = agent.run_sandbox_command("python_syntax", "src/node.py")
    assert res.passed is True
    assert res.exit_code == 0
