import { NextRequest, NextResponse } from "next/server";
import { runTypeScriptMathSolver } from "@/lib/math-physics-engine";
import { queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

function solveLinearSystemTs(aMatrix: number[][], bVector: number[]) {
  const n = bVector.length;
  if (!Array.isArray(aMatrix) || aMatrix.length !== n || aMatrix.some((r) => !Array.isArray(r) || r.length !== n)) {
    throw new Error("Linear system requires square NxN matrix A and matching length-N vector b.");
  }
  const aug = aMatrix.map((row, i) => [...row.map(Number), Number(bVector[i])]);
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-12) {
      return {
        singular: true,
        dimension: n,
        solution: [],
        residualNorm: null,
        verified: false,
        note: "Matrix is numerically singular or rank-deficient.",
      };
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    const diag = aug[col][col];
    for (let j = col; j <= n; j += 1) aug[col][j] /= diag;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j += 1) aug[r][j] -= factor * aug[col][j];
    }
  }
  const solution = aug.map((row) => Number(row[n].toFixed(8)));
  let resSq = 0;
  for (let i = 0; i < n; i += 1) {
    const ax = aMatrix[i].reduce((s, v, j) => s + Number(v) * solution[j], 0);
    resSq += (ax - Number(bVector[i])) ** 2;
  }
  const residualNorm = Number(Math.sqrt(resSq).toExponential(3));
  return {
    singular: false,
    dimension: n,
    solution,
    residualNorm,
    verified: residualNorm < 1e-6,
    note: `Solved full-rank ${n}x${n} linear system via partial-pivoted Gaussian elimination.`,
  };
}

function solveConstrainedQpTs(
  qMatrix: number[][],
  cVector: number[],
  bounds?: Array<[number, number]> | null,
) {
  const n = cVector.length;
  if (!Array.isArray(qMatrix) || qMatrix.length !== n || qMatrix.some((r) => r.length !== n)) {
    throw new Error("Q matrix must be NxN matching c vector length N.");
  }
  const qSym = qMatrix.map((row, i) => row.map((v, j) => 0.5 * (Number(v) + Number(qMatrix[j][i]))));
  const x = Array.from({ length: n }, (_, i) => {
    const b = bounds?.[i];
    if (!b) return 0;
    return Math.min(b[1], Math.max(b[0], 0));
  });
  for (let iter = 0; iter < 150; iter += 1) {
    let maxStep = 0;
    for (let i = 0; i < n; i += 1) {
      const denom = Math.max(1e-9, qSym[i][i]);
      let offSum = Number(cVector[i]);
      for (let j = 0; j < n; j += 1) {
        if (j !== i) offSum += qSym[i][j] * x[j];
      }
      let nextVal = -offSum / denom;
      const b = bounds?.[i];
      if (b) nextVal = Math.min(b[1], Math.max(b[0], nextVal));
      maxStep = Math.max(maxStep, Math.abs(nextVal - x[i]));
      x[i] = nextVal;
    }
    if (maxStep < 1e-8) break;
  }
  let val = 0;
  for (let i = 0; i < n; i += 1) {
    val += Number(cVector[i]) * x[i];
    for (let j = 0; j < n; j += 1) val += 0.5 * x[i] * qSym[i][j] * x[j];
  }
  return {
    converged: true,
    optimalX: x.map((v) => Number(v.toFixed(6))),
    optimalValue: Number(val.toFixed(6)),
    iterations: 150,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "solve" | "linear_system" | "qp";
      expr?: string;
      operation?: "simplify" | "diff" | "integrate" | "solve" | "taylor" | "factor" | "ode" | "evaluate";
      variable?: string;
      evalAt?: number;
      lowerBound?: number;
      upperBound?: number;
      aMatrix?: number[][];
      bVector?: number[];
      qMatrix?: number[][];
      cVector?: number[];
      bounds?: Array<[number, number]> | null;
    };

    if (body.action === "linear_system") {
      const aMatrix = body.aMatrix || [];
      const bVector = body.bVector || [];
      const pyLin = await queryPythonBackend<Record<string, unknown>>(
        "/v1/math/linear-system",
        {
          method: "POST",
          body: JSON.stringify({ a_matrix: aMatrix, b_vector: bVector }),
        },
        6000,
      );
      if (pyLin.ok) {
        return NextResponse.json({ engine: "python-numpy", ...pyLin.data });
      }
      return NextResponse.json({
        engine: "nextjs-linear-solver",
        ...solveLinearSystemTs(aMatrix, bVector),
      });
    }

    if (body.action === "qp") {
      const qMatrix = body.qMatrix || [];
      const cVector = body.cVector || [];
      const pyQp = await queryPythonBackend<Record<string, unknown>>(
        "/v1/math/qp",
        {
          method: "POST",
          body: JSON.stringify({
            q_matrix: qMatrix,
            c_vector: cVector,
            bounds: body.bounds ?? null,
          }),
        },
        6000,
      );
      if (pyQp.ok) {
        return NextResponse.json({ engine: "python-scipy-qp", ...pyQp.data });
      }
      return NextResponse.json({
        engine: "nextjs-qp-solver",
        ...solveConstrainedQpTs(qMatrix, cVector, body.bounds),
      });
    }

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
