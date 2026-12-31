import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { buildUnifiedDiff, validateCodeSyntaxStatic } from "@/lib/code-agent";
import { queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

const READONLY_ALLOWLIST_DIRS = ["src", "sarisa", "api", "benchmarks", "tests"];
const SENSITIVE_NAMES = new Set([".env", ".env.local", ".env.production"]);

function resolveSafeRepoPath(rel: string): string {
  const root = process.cwd();
  const cleanRel = rel.replace(/^[/\\]+/, "");
  const resolved = path.resolve(root, cleanRel);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new Error("Path traversal blocked.");
  }
  const base = path.basename(resolved);
  if (SENSITIVE_NAMES.has(base) || base.startsWith(".env")) {
    throw new Error("Access to environment files blocked.");
  }
  return resolved;
}

export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get("action") || "tree";
  const filePath = req.nextUrl.searchParams.get("path") || "";

  const pyEndpoint =
    action === "read"
      ? `/v1/code/read?path=${encodeURIComponent(filePath)}`
      : action === "git"
        ? "/v1/code/git"
        : "/v1/code/tree";
  const py = await queryPythonBackend<Record<string, unknown>>(
    pyEndpoint,
    undefined,
    2500,
  );
  if (py.ok) {
    return NextResponse.json({ engine: "python-code-sandbox", ...py.data });
  }

  try {
    if (action === "git") {
      return NextResponse.json({
        engine: "nextjs-readonly-explorer",
        is_git_repo: false,
        branch: "offline",
        status_lines: [],
        recent_commits: [],
      });
    }
    if (action === "read" && filePath) {
      const target = resolveSafeRepoPath(filePath);
      const content = await fs.readFile(target, "utf-8");
      return NextResponse.json({
        engine: "nextjs-readonly-explorer",
        path: filePath,
        content: content.slice(0, 35_000),
      });
    }

    const files: Array<{ path: string; sizeBytes: number; extension: string }> = [];
    for (const dir of READONLY_ALLOWLIST_DIRS) {
      const dirFull = path.join(process.cwd(), dir);
      try {
        const entries = await fs.readdir(dirFull, { withFileTypes: true, recursive: true });
        for (const ent of entries) {
          if (!ent.isFile()) continue;
          const parent = ent.parentPath || dirFull;
          const rel = path.relative(process.cwd(), path.join(parent, ent.name)).replace(/\\/g, "/");
          if (rel.includes("node_modules") || rel.includes("__pycache__") || rel.startsWith(".")) continue;
          files.push({
            path: rel,
            sizeBytes: 0,
            extension: path.extname(ent.name).toLowerCase(),
          });
          if (files.length >= 160) break;
        }
      } catch {
        continue;
      }
      if (files.length >= 160) break;
    }

    return NextResponse.json({ engine: "nextjs-readonly-explorer", files });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Code explorer error" },
      { status: 400 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "diff" | "validate" | "run_sandbox" | "agent_loop" | "git_branch" | "git_commit";
      path?: string;
      oldContent?: string;
      newContent?: string;
      commandKey?: string;
      goal?: string;
      revisions?: string[];
      branchName?: string;
      commitMessage?: string;
      paths?: string[];
      humanApproved?: boolean;
    };

    if (body.action === "git_branch" || body.action === "git_commit") {
      if (!body.humanApproved) {
        return NextResponse.json(
          { error: "Explicit human approval is required for repository git write actions." },
          { status: 403 },
        );
      }
      if (body.action === "git_branch") {
        const py = await queryPythonBackend<Record<string, unknown>>(
          "/v1/code/git/branch",
          {
            method: "POST",
            body: JSON.stringify({
              branch_name: body.branchName || "",
              human_approved: true,
            }),
          },
          8000,
        );
        if (py.ok) {
          return NextResponse.json({ engine: "python-code-sandbox", ...py.data });
        }
        return NextResponse.json({ error: py.reason }, { status: 503 });
      }
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/code/git/commit",
        {
          method: "POST",
          body: JSON.stringify({
            message: body.commitMessage || "",
            paths: Array.isArray(body.paths) ? body.paths : [],
            human_approved: true,
          }),
        },
        8000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-code-sandbox", ...py.data });
      }
      return NextResponse.json({ error: py.reason }, { status: 503 });
    }

    if (body.action === "agent_loop") {
      const pyLoop = await queryPythonBackend<Record<string, unknown>>(
        "/v1/code/loop",
        {
          method: "POST",
          body: JSON.stringify({
            goal: body.goal || "Synthesize and verify module",
            filename: body.path || "solution.py",
            revisions: body.revisions || (body.newContent ? [body.newContent] : []),
            command_key: body.commandKey || "python_syntax",
          }),
        },
        20_000,
      );
      if (pyLoop.ok) {
        return NextResponse.json({ engine: "python-code-sandbox", ...pyLoop.data });
      }
      return NextResponse.json(
        { error: "Autonomous sandbox loop requires connected Python worker (SARISA_API_URL)." },
        { status: 503 },
      );
    }

    if (body.action === "run_sandbox") {
      const cmdKey = body.commandKey || "pytest";
      const targetArg = cmdKey === "python_syntax" || cmdKey === "gpp_syntax" || cmdKey === "ruff" ? body.path || null : null;
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/code/run",
        {
          method: "POST",
          body: JSON.stringify({
            command_key: cmdKey,
            target_arg: targetArg,
          }),
        },
        25_000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-code-sandbox", ...py.data });
      }
      // Fallback honest static check + note
      const check = validateCodeSyntaxStatic(body.path || "snippet.py", body.newContent || "");
      return NextResponse.json({
        engine: "nextjs-static-verifier",
        sandboxConnected: false,
        passed: check.valid,
        diagnostics: check.diagnostics,
        note: "Full pytest/ruff/mypy/g++ execution requires connecting the Python FastAPI worker (SARISA_API_URL). Performed static AST/bracket syntax verification instead.",
      });
    }

    if (body.action === "validate") {
      const res = validateCodeSyntaxStatic(body.path || "code.py", body.newContent || "");
      return NextResponse.json(res);
    }

    const diff = buildUnifiedDiff(
      body.path || "untitled.py",
      body.oldContent ?? "",
      body.newContent ?? "",
    );
    return NextResponse.json({ diff });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Code action failed" },
      { status: 500 },
    );
  }
}
