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

  const py = await queryPythonBackend<Record<string, unknown>>(
    action === "read"
      ? `/v1/code/read?path=${encodeURIComponent(filePath)}`
      : "/v1/code/tree",
    undefined,
    2500,
  );
  if (py.ok) {
    return NextResponse.json({ engine: "python-code-sandbox", ...py.data });
  }

  try {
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
      action?: "diff" | "validate" | "run_sandbox";
      path?: string;
      oldContent?: string;
      newContent?: string;
      commandKey?: string;
    };

    if (body.action === "run_sandbox") {
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/code/run",
        { method: "POST", body: JSON.stringify(body) },
        15_000,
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
