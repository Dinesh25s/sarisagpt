import { NextRequest, NextResponse } from "next/server";
import {
  inspectUrdfXml,
  runEkfPrecisionLandingTs,
  type EkfLandingParams,
} from "@/lib/ekf-precision-landing";
import { calculateUrdfInertia } from "@/lib/robotics-math";
import { queryPythonBackend } from "@/lib/sarisa-core";
import { checkPhysicalActuationAllowed } from "@/lib/security-guards";

export const dynamic = "force-dynamic";

function solvePlanar2DofIkTs(l1M: number, l2M: number, targetXM: number, targetYM: number, elbowUp = false) {
  const r = Math.hypot(targetXM, targetYM);
  const reachable = r <= l1M + l2M + 1e-6 && r >= Math.abs(l1M - l2M) - 1e-6;
  const maxReach = Math.max(1e-6, l1M + l2M - 1e-5);
  const minReach = Math.abs(l1M - l2M) + 1e-5;
  const clampedR = Math.min(maxReach, Math.max(minReach, r));
  const scale = r > 1e-9 ? clampedR / r : 1;
  const tx = targetXM * scale;
  const ty = targetYM * scale;
  const cosTheta2 = Math.min(1, Math.max(-1, (tx * tx + ty * ty - l1M * l1M - l2M * l2M) / (2 * l1M * l2M)));
  const theta2 = (elbowUp ? -1 : 1) * Math.acos(cosTheta2);
  const theta1 = Math.atan2(ty, tx) - Math.atan2(l2M * Math.sin(theta2), l1M + l2M * Math.cos(theta2));
  const endXM = l1M * Math.cos(theta1) + l2M * Math.cos(theta1 + theta2);
  const endYM = l1M * Math.sin(theta1) + l2M * Math.sin(theta1 + theta2);
  const posErr = Math.hypot(endXM - targetXM, endYM - targetYM);
  return {
    reachable,
    clampedToWorkspace: !reachable,
    theta1Deg: Number(((theta1 * 180) / Math.PI).toFixed(3)),
    theta2Deg: Number(((theta2 * 180) / Math.PI).toFixed(3)),
    endEffectorXM: Number(endXM.toFixed(5)),
    endEffectorYM: Number(endYM.toFixed(5)),
    positionErrorM: Number(posErr.toFixed(5)),
  };
}

function simulatePidStepTs(kp: number, ki: number, kd: number, massKg = 1.5, damping = 1.2) {
  const dt = 0.02;
  const steps = 250;
  let x = 0;
  let v = 0;
  let integ = 0;
  let prevErr = 1;
  let peak = 0;
  const timeS: number[] = [];
  const response: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const err = 1 - x;
    integ = Math.max(-10, Math.min(10, integ + err * dt));
    const deriv = i === 0 ? 0 : (err - prevErr) / dt;
    const u = Math.max(-60, Math.min(60, kp * err + ki * integ + kd * deriv));
    const a = (u - damping * v) / Math.max(0.1, massKg);
    v += a * dt;
    x += v * dt;
    prevErr = err;
    peak = Math.max(peak, x);
    timeS.push(Number((i * dt).toFixed(3)));
    response.push(Number(x.toFixed(4)));
  }
  const steadyStateError = Number(Math.abs(1 - response[response.length - 1]).toFixed(5));
  const overshootPct = Number(Math.max(0, (peak - 1) * 100).toFixed(2));
  const tail = response.slice(-15);
  const stable = steadyStateError < 0.05 && Math.max(...tail) - Math.min(...tail) < 0.05;
  return {
    timeS,
    response,
    overshootPct,
    steadyStateError,
    stable,
  };
}

function solveLinearMpc2dTs(initialPos: number, initialVel: number, horizon: number, uMax: number) {
  const dt = 0.2;
  const n = Math.max(4, Math.min(30, horizon));
  const uSeq = Array.from({ length: n }, () => 0);
  const rollout = (controls: number[]) => {
    let p = initialPos;
    let v = initialVel;
    const posHist = [p];
    let cost = 0;
    for (let k = 0; k < n; k += 1) {
      const u = controls[k];
      cost += 6 * p * p + 0.8 * v * v + 0.2 * u * u;
      p = p + dt * v + 0.5 * dt * dt * u;
      v = v + dt * u;
      posHist.push(p);
    }
    cost += 25 * p * p + 4 * v * v;
    return { cost, posHist, terminalError: Math.abs(p) };
  };
  for (let iter = 0; iter < 80; iter += 1) {
    let maxStep = 0;
    for (let k = 0; k < n; k += 1) {
      const baseCost = rollout(uSeq).cost;
      const up = [...uSeq];
      const dn = [...uSeq];
      up[k] += 1;
      dn[k] -= 1;
      const fPlus = rollout(up).cost;
      const fMinus = rollout(dn).cost;
      const d1 = 0.5 * (fPlus - fMinus);
      const d2 = Math.max(1e-9, fPlus + fMinus - 2 * baseCost);
      const nextU = Math.max(-uMax, Math.min(uMax, uSeq[k] - d1 / d2));
      maxStep = Math.max(maxStep, Math.abs(nextU - uSeq[k]));
      uSeq[k] = nextU;
    }
    if (maxStep < 1e-7) break;
  }
  const fin = rollout(uSeq);
  return {
    converged: fin.terminalError < 0.25,
    horizon: n,
    uMax,
    controls: uSeq.map((u) => Number(u.toFixed(4))),
    trajectoryPos: fin.posHist.map((p) => Number(p.toFixed(4))),
    terminalError: Number(fin.terminalError.toFixed(5)),
    maxAbsControl: Number(Math.max(...uSeq.map((u) => Math.abs(u))).toFixed(4)),
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "ekf_landing" | "urdf" | "actuation_check" | "inertia" | "ik_2dof" | "pid_step" | "mpc_2d";
      params?: EkfLandingParams;
      urdfXml?: string;
      humanApproved?: boolean;
      shape?: "box" | "cylinder" | "sphere";
      massKg?: number;
      xM?: number;
      yM?: number;
      zM?: number;
      radiusM?: number;
      lengthM?: number;
      axis?: "x" | "y" | "z";
      l1M?: number;
      l2M?: number;
      targetXM?: number;
      targetYM?: number;
      elbowUp?: boolean;
      kp?: number;
      ki?: number;
      kd?: number;
      damping?: number;
      initialPos?: number;
      initialVel?: number;
      horizon?: number;
      uMax?: number;
    };

    const action = body.action || "ekf_landing";

    if (action === "actuation_check") {
      return NextResponse.json(checkPhysicalActuationAllowed(Boolean(body.humanApproved)));
    }

    if (action === "urdf") {
      const xml = String(body.urdfXml || "").trim();
      if (!xml) {
        return NextResponse.json({ error: "URDF XML payload is required." }, { status: 400 });
      }
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/robotics/urdf",
        { method: "POST", body: JSON.stringify({ xml_content: xml }) },
        5000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-robotics", ...py.data });
      }
      return NextResponse.json({ engine: "nextjs-urdf-inspector", ...inspectUrdfXml(xml) });
    }

    if (action === "inertia") {
      const pyPayload = {
        shape: body.shape || "cylinder",
        mass_kg: body.massKg ?? 2.0,
        x_m: body.xM ?? 0.4,
        y_m: body.yM ?? 0.3,
        z_m: body.zM ?? 0.12,
        radius_m: body.radiusM ?? 0.1,
        length_m: body.lengthM ?? 0.3,
        axis: body.axis || "z",
      };
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/robotics/inertia",
        { method: "POST", body: JSON.stringify(pyPayload) },
        5000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-robotics", ...py.data });
      }
      return NextResponse.json({
        engine: "nextjs-inertia-solver",
        ...calculateUrdfInertia({
          shape: pyPayload.shape,
          massKg: pyPayload.mass_kg,
          xM: pyPayload.x_m,
          yM: pyPayload.y_m,
          zM: pyPayload.z_m,
          radiusM: pyPayload.radius_m,
          lengthM: pyPayload.length_m,
          axis: pyPayload.axis,
        }),
      });
    }

    if (action === "ik_2dof") {
      const pyPayload = {
        l1_m: body.l1M ?? 1.0,
        l2_m: body.l2M ?? 0.8,
        target_x_m: body.targetXM ?? 1.2,
        target_y_m: body.targetYM ?? 0.7,
        elbow_up: Boolean(body.elbowUp),
      };
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/robotics/ik-2dof",
        { method: "POST", body: JSON.stringify(pyPayload) },
        5000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-robotics", ...py.data });
      }
      return NextResponse.json({
        engine: "nextjs-ik-solver",
        ...solvePlanar2DofIkTs(
          pyPayload.l1_m,
          pyPayload.l2_m,
          pyPayload.target_x_m,
          pyPayload.target_y_m,
          pyPayload.elbow_up,
        ),
      });
    }

    if (action === "pid_step") {
      const pyPayload = {
        kp: body.kp ?? 14.0,
        ki: body.ki ?? 3.5,
        kd: body.kd ?? 6.0,
        mass_kg: body.massKg ?? 1.5,
        damping: body.damping ?? 1.2,
      };
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/robotics/pid-step",
        { method: "POST", body: JSON.stringify(pyPayload) },
        5000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-robotics", ...py.data });
      }
      return NextResponse.json({
        engine: "nextjs-pid-solver",
        ...simulatePidStepTs(pyPayload.kp, pyPayload.ki, pyPayload.kd, pyPayload.mass_kg, pyPayload.damping),
      });
    }

    if (action === "mpc_2d") {
      const pyPayload = {
        initial_pos: body.initialPos ?? 2.0,
        initial_vel: body.initialVel ?? 0.0,
        horizon: body.horizon ?? 14,
        u_max: body.uMax ?? 3.0,
      };
      const py = await queryPythonBackend<Record<string, unknown>>(
        "/v1/robotics/mpc-2d",
        { method: "POST", body: JSON.stringify(pyPayload) },
        5000,
      );
      if (py.ok) {
        return NextResponse.json({ engine: "python-robotics", ...py.data });
      }
      return NextResponse.json({
        engine: "nextjs-mpc-solver",
        ...solveLinearMpc2dTs(pyPayload.initial_pos, pyPayload.initial_vel, pyPayload.horizon, pyPayload.u_max),
      });
    }

    const p = body.params || {};
    const pyEkfBody = {
      ...(p.dtS !== undefined ? { dt_s: p.dtS } : {}),
      ...(p.durationS !== undefined ? { duration_s: p.durationS } : {}),
      ...(p.initialX !== undefined ? { initial_x: p.initialX } : {}),
      ...(p.initialY !== undefined ? { initial_y: p.initialY } : {}),
      ...(p.initialZ !== undefined ? { initial_z: p.initialZ } : {}),
      ...(p.gustMagnitudeMps2 !== undefined ? { gust_magnitude_mps2: p.gustMagnitudeMps2 } : {}),
      ...(p.tagDropoutStartS !== undefined ? { tag_dropout_start_s: p.tagDropoutStartS } : {}),
      ...(p.tagDropoutEndS !== undefined ? { tag_dropout_end_s: p.tagDropoutEndS } : {}),
      ...(p.seed !== undefined ? { seed: p.seed } : {}),
    };

    const py = await queryPythonBackend<Record<string, unknown>>(
      "/v1/robotics/ekf-landing",
      { method: "POST", body: JSON.stringify(pyEkfBody) },
      8000,
    );
    if (py.ok) {
      return NextResponse.json({ engine: "python-numpy-ekf", ...py.data });
    }

    const sim = runEkfPrecisionLandingTs(body.params);
    return NextResponse.json({
      engine: "nextjs-joseph-ekf",
      sitlStatus: {
        gazeboAvailable: false,
        ardupilotSitlAvailable: false,
        physicalActuationLocked: true,
        activeMode: "Serverless Joseph-Form 9-State Kinematic EKF (No local Gazebo binary)",
      },
      ...sim,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Robotics lab error" },
      { status: 400 },
    );
  }
}
