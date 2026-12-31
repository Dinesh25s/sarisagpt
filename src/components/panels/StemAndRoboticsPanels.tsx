"use client";

import { useState } from "react";
import {
  Activity,
  Award,
  Calculator,
  Compass,
  Download,
  Play,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import KatexBlock from "../KatexBlock";
import ScientificChart from "../ScientificChart";
import TelemetryBay3D from "../TelemetryBay3D";
import type { EkfLandingSimulationOutput } from "@/lib/ekf-precision-landing";

export function MathematicsPanel() {
  const [expr, setExpr] = useState("x^3 + sin(2*x)");
  const [operation, setOperation] = useState<"diff" | "integrate" | "simplify" | "solve" | "taylor" | "ode" | "evaluate">("diff");
  const [evalAt, setEvalAt] = useState("1.0");
  const [lower, setLower] = useState("0");
  const [upper, setUpper] = useState("3");
  const [result, setResult] = useState<{
    engine?: string;
    result_str?: string;
    numeric_eval?: number | null;
    numericValue?: number | null;
    roots?: number[];
    latex?: string;
    residual_check?: number | null;
    residualCheck?: number | null;
    verified?: boolean;
    steps?: string[];
    assumptions?: string[];
    notes?: string[];
    notebook_json?: string;
    notebookJson?: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [linResult, setLinResult] = useState<string>("");
  const [matrixStr, setMatrixStr] = useState("[[4, 1], [1, 3]]");
  const [vecStr, setVecStr] = useState("[1, 2]");

  const runLinearOrQp = async (kind: "linear_system" | "qp") => {
    setError("");
    try {
      const mat = JSON.parse(matrixStr) as number[][];
      const vec = JSON.parse(vecStr) as number[];
      const payload =
        kind === "linear_system"
          ? { action: "linear_system", aMatrix: mat, bVector: vec }
          : { action: "qp", qMatrix: mat, cVector: vec, bounds: [[0, 1.5], [0, 2.0]] };
      const res = await fetch("/api/math", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Solver error");
      setLinResult(JSON.stringify(data, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid JSON matrix/vector input");
    }
  };

  const runMath = async () => {
    setError("");
    try {
      const res = await fetch("/api/math", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expr,
          operation,
          variable: "x",
          evalAt: Number(evalAt),
          lowerBound: Number(lower),
          upperBound: Number(upper),
        }),
      });
      const data = (await res.json()) as typeof result & { error?: string };
      if (!res.ok) throw new Error(data.error || "Math error");
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed math solve");
    }
  };

  const downloadNotebook = () => {
    const nb = result?.notebook_json || result?.notebookJson;
    if (!nb) return;
    const blob = new Blob([nb], { type: "application/x-ipynb+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sarisagpt_math_verification.ipynb";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Calculator className="h-5 w-5 text-[var(--accent-cyan)]" />
              Sarisa Mathematics &amp; Verification Engine
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              SymPy symbolic calculus/ODEs (when FastAPI online) + safe deterministic numerical root-bracketing, Taylor &amp; Simpson verifier.
            </p>
          </div>
          {(result?.notebook_json || result?.notebookJson) && (
            <button
              type="button"
              onClick={downloadNotebook}
              className="sr-panel-strong inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" /> Export .ipynb Notebook
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <input
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            placeholder="Expression in x, e.g. x^3 + sin(2*x) or y'(x)+2*y(x)=0"
            className="sr-panel-strong sm:col-span-2 rounded-xl px-3 py-2 font-mono text-sm outline-none"
          />
          <select
            value={operation}
            onChange={(e) => setOperation(e.target.value as typeof operation)}
            className="sr-panel-strong rounded-xl px-3 py-2 text-xs"
          >
            <option value="diff">Derivative (d/dx)</option>
            <option value="integrate">Integral</option>
            <option value="solve">Solve Roots (f(x)=0)</option>
            <option value="taylor">Taylor / Maclaurin Series</option>
            <option value="simplify">Simplify (SymPy)</option>
            <option value="ode">Solve ODE (dsolve)</option>
            <option value="evaluate">Evaluate f(x)</option>
          </select>
          <button
            type="button"
            onClick={runMath}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950"
          >
            <Play className="h-4 w-4" /> Verify Compute
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">Evaluate at x =</span>
            <input
              value={evalAt}
              onChange={(e) => setEvalAt(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">Lower / Root bracket min</span>
            <input
              value={lower}
              onChange={(e) => setLower(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">Upper / Root bracket max</span>
            <input
              value={upper}
              onChange={(e) => setUpper(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        {result && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between text-xs">
              <span className="font-semibold text-emerald-400">
                {result.verified ? "VERIFIED" : "CHECK WARNING"} · Engine: {result.engine}
              </span>
              <span className="font-mono text-[var(--text-muted)]">
                Residual: {String(result.residual_check ?? result.residualCheck ?? 0)}
              </span>
            </div>
            {result.latex && <KatexBlock tex={result.latex} className="py-1 text-base" />}
            {(result.numeric_eval ?? result.numericValue) !== undefined && (
              <p className="font-mono text-xs">
                Numeric Value: <strong>{String(result.numeric_eval ?? result.numericValue)}</strong>
              </p>
            )}
            {result.steps && result.steps.length > 0 && (
              <div className="space-y-1 border-t border-emerald-500/15 pt-2 text-xs">
                <p className="font-semibold text-emerald-300">Derivation Steps</p>
                {result.steps.map((s, i) => (
                  <p key={i} className="font-mono text-[11px] text-slate-200">{s}</p>
                ))}
              </div>
            )}
            {result.assumptions && result.assumptions.length > 0 && (
              <p className="text-[11px] text-amber-200/80">
                Assumptions: {result.assumptions.join(" · ")}
              </p>
            )}
            {result.notes?.map((n, i) => (
              <p key={i} className="text-xs text-[var(--text-muted)]">
                {n}
              </p>
            ))}
          </div>
        )}

        <div className="border-t border-[var(--border-subtle)] pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold">
                Matrix Linear System (Ax = b) &amp; Box-Constrained Convex QP
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Solves linear systems (Ax = b) and convex quadratic programs (0.5 x&#7488; Q x + c&#7488; x) via SciPy/NumPy or deterministic TypeScript fallback.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void runLinearOrQp("linear_system")}
                className="sr-panel-strong rounded-lg px-3 py-1.5 text-xs font-medium hover:border-cyan-500/40"
              >
                Solve Ax = b
              </button>
              <button
                type="button"
                onClick={() => void runLinearOrQp("qp")}
                className="sr-panel-strong rounded-lg px-3 py-1.5 text-xs font-medium hover:border-cyan-500/40"
              >
                Solve Convex QP
              </button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">Matrix A / Q (JSON 2D array)</span>
              <input
                value={matrixStr}
                onChange={(e) => setMatrixStr(e.target.value)}
                className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-muted)]">Vector b / c (JSON 1D array)</span>
              <input
                value={vecStr}
                onChange={(e) => setVecStr(e.target.value)}
                className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
              />
            </label>
          </div>
          {linResult && (
            <pre className="max-h-40 overflow-auto rounded-xl bg-slate-950/90 p-3 font-mono text-[11px] text-cyan-300">
              {linResult}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

export function PhysicsPanel() {
  const [lhsUnit, setLhsUnit] = useState("N*m");
  const [rhsUnit, setRhsUnit] = useState("kg*m^2/s^2");
  const [dimReport, setDimReport] = useState<{
    consistent?: boolean;
    dimensionSummary?: string;
    dimension_summary?: string;
  } | null>(null);

  const [massKg, setMassKg] = useState("2.0");
  const [stiffnessK, setStiffnessK] = useState("24");
  const [dampingC, setDampingC] = useState("2.2");
  const [oscData, setOscData] = useState<{
    timeS?: number[];
    time_s?: number[];
    positionM?: number[];
    position_m?: number[];
    energyJ?: number[];
    energy_j?: number[];
    dampingRatioZeta?: number;
    damping_ratio_zeta?: number;
    regime?: string;
    validityLimits?: string[];
    validity_limits?: string[];
  } | null>(null);
  const [rotorOut, setRotorOut] = useState<string>("");

  const checkDim = async () => {
    const res = await fetch("/api/physics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dimensions", lhsUnit, rhsUnit }),
    });
    setDimReport((await res.json()) as typeof dimReport);
  };

  const runOscillator = async () => {
    const res = await fetch("/api/physics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "oscillator",
        massKg: Number(massKg),
        stiffnessK: Number(stiffnessK),
        dampingC: Number(dampingC),
        x0M: 0.8,
        durationS: 4.5,
      }),
    });
    setOscData((await res.json()) as typeof oscData);
  };

  const runRotorHover = async () => {
    const res = await fetch("/api/physics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rotor_hover",
        massKg: Number(massKg) || 2.5,
        rotorCount: 4,
        propDiameterM: 0.38,
        rpm: 6500,
      }),
    });
    setRotorOut(JSON.stringify(await res.json(), null, 2));
  };

  const times = oscData?.timeS || oscData?.time_s || [];
  const pos = oscData?.positionM || oscData?.position_m || [];
  const energy = oscData?.energyJ || oscData?.energy_j || [];

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-bold flex items-center gap-2">
          <Activity className="h-5 w-5 text-[var(--accent-cyan)]" />
          Sarisa Physics: 7D SI Dimensional Check &amp; RK4 Dynamics Simulator
        </h2>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            value={lhsUnit}
            onChange={(e) => setLhsUnit(e.target.value)}
            placeholder="LHS SI unit (e.g. N*m)"
            className="sr-panel-strong rounded-xl px-3 py-2 font-mono text-xs"
          />
          <input
            value={rhsUnit}
            onChange={(e) => setRhsUnit(e.target.value)}
            placeholder="RHS SI unit (e.g. kg*m^2/s^2)"
            className="sr-panel-strong rounded-xl px-3 py-2 font-mono text-xs"
          />
          <button
            type="button"
            onClick={checkDim}
            className="rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Verify SI Dimensions
          </button>
        </div>

        {dimReport && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              dimReport.consistent
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            {dimReport.consistent ? "DIMENSIONALLY CONSISTENT" : "DIMENSIONAL MISMATCH"} ·{" "}
            {dimReport.dimensionSummary || dimReport.dimension_summary}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-4 border-t border-[var(--border-subtle)] pt-4">
          <label className="text-xs space-y-1">
            <span className="text-[var(--text-muted)]">Mass (kg)</span>
            <input
              value={massKg}
              onChange={(e) => setMassKg(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--text-muted)]">Stiffness k (N/m)</span>
            <input
              value={stiffnessK}
              onChange={(e) => setStiffnessK(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--text-muted)]">Damping c (N*s/m)</span>
            <input
              value={dampingC}
              onChange={(e) => setDampingC(e.target.value)}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={runOscillator}
              className="flex-1 rounded-xl bg-[var(--accent-cyan)] px-3 py-2 text-xs font-semibold text-slate-950"
            >
              Simulate RK4 ODE
            </button>
            <button
              type="button"
              onClick={() => void runRotorHover()}
              className="sr-panel-strong rounded-xl px-3 py-2 text-xs font-medium hover:border-cyan-500/40"
            >
              Rotor Hover
            </button>
          </div>
        </div>
        {rotorOut && (
          <pre className="max-h-36 overflow-auto rounded-xl bg-slate-950/90 p-3 font-mono text-[11px] text-cyan-300">
            {rotorOut}
          </pre>
        )}
      </div>

      {times.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="sr-panel rounded-lg px-3 py-1.5">
              Regime: <strong>{oscData?.regime}</strong> (zeta ={" "}
              {oscData?.dampingRatioZeta ?? oscData?.damping_ratio_zeta})
            </span>
          </div>
          <ScientificChart
            title="Damped Mechanical System Trajectory & Energy Decay (RK4)"
            xLabel="Time (s)"
            yLabel="Amplitude (m) / Energy (J)"
            xValues={times}
            series={[
              { label: "Position x(t) [m]", color: "#22d3ee", values: pos },
              { label: "Mechanical Energy E(t) [J]", color: "#e8913c", values: energy, dashed: true },
            ]}
          />
        </div>
      )}
    </div>
  );
}

export function RoboticsEkfLabPanel() {
  const [gust, setGust] = useState(1.15);
  const [dropoutStart, setDropoutStart] = useState(6.0);
  const [dropoutEnd, setDropoutEnd] = useState(9.0);
  const [sim, setSim] = useState<(EkfLandingSimulationOutput & { engine?: string }) | null>(null);
  const [urdfXml, setUrdfXml] = useState(
    `<robot name="sarisa_drone_arm">\n  <link name="base_link"/>\n  <link name="gimbal_link"/>\n  <joint name="gimbal_pitch" type="revolute">\n    <parent link="base_link"/>\n    <child link="gimbal_link"/>\n    <limit lower="-1.5" upper="0.2" effort="5" velocity="2.0"/>\n  </joint>\n</robot>`,
  );
  const [urdfOut, setUrdfOut] = useState<string>("");
  const [solverOut, setSolverOut] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const runRoboticsSolver = async (subAction: "inertia" | "ik_2dof" | "pid_step" | "mpc_2d") => {
    const res = await fetch("/api/robotics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        subAction === "inertia"
          ? { action: "inertia", shape: "cylinder", massKg: 2.0, radiusM: 0.05, lengthM: 0.6, axis: "x" }
          : subAction === "ik_2dof"
            ? { action: "ik_2dof", l1M: 1.0, l2M: 0.8, targetXM: 1.1, targetYM: 0.7 }
            : subAction === "pid_step"
              ? { action: "pid_step", kp: 14.0, ki: 3.5, kd: 6.0 }
              : { action: "mpc_2d", initialPos: 2.0, horizon: 14, uMax: 3.0 },
      ),
    });
    setSolverOut(JSON.stringify(await res.json(), null, 2));
  };

  const runEkf = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/robotics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ekf_landing",
          params: {
            gustMagnitudeMps2: gust,
            tagDropoutStartS: dropoutStart,
            tagDropoutEndS: dropoutEnd,
          },
        }),
      });
      const data = (await res.json()) as EkfLandingSimulationOutput & { engine?: string };
      setSim(data);
    } finally {
      setLoading(false);
    }
  };

  const inspectUrdf = async () => {
    const res = await fetch("/api/robotics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "urdf", urdfXml }),
    });
    setUrdfOut(JSON.stringify(await res.json(), null, 2));
  };

  const downloadText = (filename: string, text: string) => {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold flex items-center gap-2">
              <Compass className="h-5 w-5 text-[var(--accent-cyan)]" />
              Flagship Robotics Lab: 9-State Joseph EKF Drone Precision Landing
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              End-to-end IMU + Barometer + AprilTag PnP + GPS sensor fusion under wind gust disturbance &amp; camera dropout. Supervisory layer only — hardware arming locked by default.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" /> Hardware Actuation Locked
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">Wind Gust (m/s^2): {gust}</span>
            <input
              type="range"
              min="0"
              max="2.5"
              step="0.1"
              value={gust}
              onChange={(e) => setGust(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">AprilTag Dropout Start (s)</span>
            <input
              type="number"
              value={dropoutStart}
              onChange={(e) => setDropoutStart(Number(e.target.value))}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-muted)]">AprilTag Dropout End (s)</span>
            <input
              type="number"
              value={dropoutEnd}
              onChange={(e) => setDropoutEnd(Number(e.target.value))}
              className="sr-panel-strong w-full rounded-lg px-2.5 py-1.5 font-mono"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={runEkf}
              disabled={loading}
              className="w-full rounded-xl bg-[var(--accent-cyan)] px-4 py-2.5 text-xs font-semibold text-slate-950"
            >
              {loading ? "Simulating..." : "Run EKF Fusion Benchmark"}
            </button>
          </div>
        </div>
      </div>

      {sim && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">9-State Joseph EKF RMSE</div>
              <div className="mt-1 font-display text-xl font-bold text-emerald-400">
                {(sim.ekfRmseM ?? (sim as unknown as { ekf_rmse_m?: number }).ekf_rmse_m ?? 0).toFixed(4)} m
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Complementary Filter RMSE</div>
              <div className="mt-1 font-display text-xl font-bold text-amber-300">
                {(sim.complementaryRmseM ?? (sim as unknown as { complementary_rmse_m?: number }).complementary_rmse_m ?? 0).toFixed(4)} m
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Raw GPS + Baro RMSE</div>
              <div className="mt-1 font-display text-xl font-bold text-rose-400">
                {(sim.rawGpsRmseM ?? (sim as unknown as { raw_gps_rmse_m?: number }).raw_gps_rmse_m ?? 0).toFixed(4)} m
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Gain vs Raw Sensor</div>
              <div className="mt-1 font-display text-xl font-bold text-[var(--accent-cyan)]">
                +{(sim.ekfImprovementVsRawPct ?? (sim as unknown as { ekf_improvement_vs_raw_pct?: number }).ekf_improvement_vs_raw_pct ?? 0).toFixed(1)}%
              </div>
            </div>
          </div>

          <ScientificChart
            title="Drone Precision Landing 3D Position Error (EKF vs Raw GPS+Baro)"
            xLabel="Flight Time (s)"
            yLabel="Position Error (m)"
            xValues={sim.timeS || (sim as unknown as { time_s?: number[] }).time_s || []}
            shadedRangeX={[dropoutStart, dropoutEnd]}
            shadedLabel="AprilTag Camera Dropout"
            series={[
              {
                label: "9-State Joseph EKF Error (m)",
                color: "#34d399",
                values: sim.errorEkfM || (sim as unknown as { position_error_ekf_m?: number[] }).position_error_ekf_m || [],
              },
              {
                label: "Raw Noisy GPS+Baro Error (m)",
                color: "#f87171",
                values: sim.errorRawM || (sim as unknown as { position_error_raw_m?: number[] }).position_error_raw_m || [],
                dashed: true,
              },
            ]}
          />

          <div className="sr-panel rounded-xl p-4 space-y-2">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Mathematical Formulation (Joseph PSD Covariance Update)
            </h3>
            {(sim.latexDerivations || (sim as unknown as { latex_derivations?: string[] }).latex_derivations || []).map(
              (tex, i) => (
                <KatexBlock key={i} tex={tex} className="text-sm" />
              ),
            )}
          </div>

          <div className="sr-panel rounded-xl p-4 space-y-2">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Exportable Engineering Artifacts (ROS 2 / Docker / Telemetry / Notebook)
            </h3>
            <div className="flex flex-wrap gap-2">
              {Object.entries(sim.artifacts || {}).map(([name, content]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => downloadText(name, content)}
                  className="sr-panel-strong inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs hover:border-cyan-500/40"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-cyan)]" /> {name}
                </button>
              ))}
              {sim.csvTelemetry && (
                <button
                  type="button"
                  onClick={() => downloadText("ekf_landing_telemetry.csv", sim.csvTelemetry)}
                  className="sr-panel-strong inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs hover:border-cyan-500/40"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" /> ekf_landing_telemetry.csv
                </button>
              )}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Limitations: {(sim.limitations || []).join(" · ")}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="sr-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">URDF / Xacro Kinematic Inspector</h3>
            <button
              type="button"
              onClick={inspectUrdf}
              className="rounded-lg bg-[var(--accent-cyan)] px-3 py-1.5 text-xs font-semibold text-slate-950"
            >
              Inspect URDF
            </button>
          </div>
          <textarea
            value={urdfXml}
            onChange={(e) => setUrdfXml(e.target.value)}
            rows={7}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-slate-950/80 p-2.5 font-mono text-xs text-slate-100"
          />
          {urdfOut && (
            <pre className="max-h-40 overflow-auto rounded-xl bg-slate-950/90 p-2.5 font-mono text-[11px] text-cyan-300">
              {urdfOut}
            </pre>
          )}
        </div>

        <div className="sr-panel rounded-2xl p-4 space-y-3">
          <TelemetryBay3D vehicle="multirotor" />
          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Kinematics, 3D Inertia &amp; Control Solvers
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runRoboticsSolver("inertia")}
                className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
              >
                Axis-X Cylinder Inertia
              </button>
              <button
                type="button"
                onClick={() => void runRoboticsSolver("ik_2dof")}
                className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
              >
                2-DoF Planar IK
              </button>
              <button
                type="button"
                onClick={() => void runRoboticsSolver("pid_step")}
                className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
              >
                PID Step Response
              </button>
              <button
                type="button"
                onClick={() => void runRoboticsSolver("mpc_2d")}
                className="sr-panel-strong rounded-lg px-2.5 py-1.5 text-[11px] font-medium hover:border-cyan-500/40"
              >
                Constrained 2D MPC
              </button>
            </div>
            {solverOut && (
              <pre className="max-h-36 overflow-auto rounded-xl bg-slate-950/90 p-2.5 font-mono text-[11px] text-emerald-300">
                {solverOut}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SarisaBenchExperimentsPanel() {
  const [report, setReport] = useState<{
    engine?: string;
    suiteName?: string;
    suite_name?: string;
    totalCases?: number;
    total_cases?: number;
    passedCases?: number;
    passed_cases?: number;
    passRatePct?: number;
    pass_rate_pct?: number;
    totalDurationMs?: number;
    total_duration_ms?: number;
    cases?: Array<{
      caseId?: string;
      case_id?: string;
      domain: string;
      title: string;
      passed: boolean;
      metricName?: string;
      metric_name?: string;
      metricValue?: number;
      metric_value?: number;
      detail: string;
    }>;
  } | null>(null);
  const [running, setRunning] = useState(false);

  const runBench = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/bench", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run" }),
      });
      setReport((await res.json()) as typeof report);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="sr-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Award className="h-5 w-5 text-[var(--accent-cyan)]" />
            SarisaBench Executable Evaluation Suite
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Every metric displayed below is generated on demand from live executable Math, Physics, Robotics EKF, Code Security, RAG, and Routing tests. Never hardcoded.
          </p>
        </div>
        <button
          type="button"
          onClick={runBench}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-cyan)] px-4 py-2.5 text-xs font-semibold text-slate-950"
        >
          <Play className="h-4 w-4" />
          {running ? "Running Verifiers..." : "Execute Live SarisaBench"}
        </button>
      </div>

      {report && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Executed Cases</div>
              <div className="font-display text-xl font-bold">
                {report.passedCases ?? report.passed_cases} / {report.totalCases ?? report.total_cases}
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Pass Rate</div>
              <div className="font-display text-xl font-bold text-emerald-400">
                {report.passRatePct ?? report.pass_rate_pct}%
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Duration</div>
              <div className="font-display text-xl font-bold">
                {report.totalDurationMs ?? report.total_duration_ms} ms
              </div>
            </div>
            <div className="sr-panel rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Execution Engine</div>
              <div className="font-mono text-xs font-semibold text-[var(--accent-cyan)] mt-1">
                {report.engine}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {(report.cases || []).map((c, idx) => (
              <div key={idx} className="sr-panel rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className={`h-4 w-4 ${c.passed ? "text-emerald-400" : "text-rose-400"}`}
                    />
                    <span className="font-display text-sm font-semibold">{c.title}</span>
                    <span className="rounded bg-slate-500/15 px-2 py-0.5 font-mono text-[10px] uppercase">
                      {c.domain}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">{c.detail}</p>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    c.passed ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"
                  }`}
                >
                  {c.passed ? "PASS" : "FAIL"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
