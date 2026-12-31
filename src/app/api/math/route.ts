import { NextRequest, NextResponse } from "next/server";
import { runTypeScriptMathSolver } from "@/lib/math-physics-engine";
import { queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      expr?: string;
      operation?: "simplify" | "diff" | "integrate" | "solve" | "taylor" | "factor" | "ode" | "evaluate";
      variable?: string;
      evalAt?: number;
      lowerBound?: number;
      upperBound?: number;
    };
    const expr = String(body.expr || "").trim();
    if (!expr) {
      return NextResponse.json({ error: "Mathematical expression is required." }, { status: 400 });
    }

    const py = await queryPythonBackend<Record<string, unknown>>(
      "/v1/math/solve",
      {
        method: "POST",
        body: JSON.stringify({
          expr_str: expr,
          operation: body.operation || "simplify",
          variable: body.variable || "x",
          eval_at: body.evalAt ?? null,
          lower_bound: body.lowerBound ?? null,
          upper_bound: body.upperBound ?? null,
        }),
      },
      6000,
    );
    if (py.ok) {
      return NextResponse.json({ engine: "python-sympy", ...py.data });
    }

    const op =
      body.operation === "diff"
        ? "diff_numeric"
        : body.operation === "integrate"
          ? "integrate_numeric"
          : body.operation === "solve"
            ? "solve"
            : body.operation === "taylor"
              ? "taylor"
              : body.operation === "simplify" || body.operation === "factor"
                ? "simplify"
                : "evaluate";
    const result = runTypeScriptMathSolver({
      expr,
      operation: op,
      variable: body.variable || "x",
      xValue: body.evalAt ?? 1.25,
      lower: body.lowerBound ?? 0,
      upper: body.upperBound ?? 2,
    });
    return NextResponse.json({ engine: "nextjs-deterministic-math", ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Math verification failed" },
      { status: 400 },
    );
  }
}
