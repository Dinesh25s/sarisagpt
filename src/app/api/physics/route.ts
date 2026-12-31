import { NextRequest, NextResponse } from "next/server";
import {
  checkSiDimensions,
  simulateDampedOscillatorTs,
} from "@/lib/math-physics-engine";
import { queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "dimensions" | "oscillator" | "rotor_hover";
      lhsUnit?: string;
      rhsUnit?: string;
      massKg?: number;
      stiffnessK?: number;
      dampingC?: number;
      x0M?: number;
      durationS?: number;
      rotorCount?: number;
      propDiameterM?: number;
      rpm?: number;
    };

    const action = body.action || "oscillator";
    if (!["dimensions", "oscillator", "rotor_hover"].includes(action)) {
      return NextResponse.json({ error: `Unsupported physics action: ${action}` }, { status: 400 });
    }

    const pyPayload =
      action === "dimensions"
        ? { lhs_unit: body.lhsUnit || "N", rhs_unit: body.rhsUnit || "kg*m/s^2" }
        : action === "rotor_hover"
          ? {
              mass_kg: body.massKg ?? 2.5,
              rotor_count: body.rotorCount ?? 4,
              prop_diameter_m: body.propDiameterM ?? 0.38,
              rpm: body.rpm ?? 6500,
            }
          : {
              mass_kg: body.massKg ?? 1.8,
              stiffness_k: body.stiffnessK ?? 36.0,
              damping_c: body.dampingC ?? 6.0,
              x0_m: body.x0M ?? 0.5,
              duration_s: body.durationS ?? 4.0,
            };

    const py = await queryPythonBackend<Record<string, unknown>>(
      `/v1/physics/${action}`,
      { method: "POST", body: JSON.stringify(pyPayload) },
      6000,
    );
    if (py.ok) {
      return NextResponse.json({ engine: "python-scipy", ...py.data });
    }

    if (action === "dimensions") {
      const report = checkSiDimensions(body.lhsUnit || "N", body.rhsUnit || "kg*m/s^2");
      return NextResponse.json({ engine: "nextjs-si-verifier", ...report });
    }

    if (action === "rotor_hover") {
      const m = body.massKg ?? 2.4;
      const nRot = body.rotorCount ?? 4;
      const d = body.propDiameterM ?? 0.38;
      const weight = m * 9.80665;
      const area = nRot * Math.PI * (d / 2) ** 2;
      const idealPower = weight ** 1.5 / Math.sqrt(2 * 1.225 * area);
      const hoverPowerW = Number((idealPower / 0.72).toFixed(2));
      const vTip = Math.PI * d * ((body.rpm ?? 6500) / 60);
      return NextResponse.json({
        engine: "nextjs-aero-solver",
        massKg: m,
        totalThrustN: Number(weight.toFixed(3)),
        hoverPowerW,
        diskLoadingNm2: Number((weight / area).toFixed(2)),
        tipMach: Number((vTip / 340.3).toFixed(4)),
        warnings: ["Momentum-theory still air ISA rho=1.225 kg/m^3 hover estimate (FM=0.72)."],
      });
    }

    const sim = simulateDampedOscillatorTs({
      massKg: body.massKg,
      stiffnessK: body.stiffnessK,
      dampingC: body.dampingC,
      x0M: body.x0M,
      durationS: body.durationS,
    });
    return NextResponse.json({ engine: "nextjs-rk4", ...sim });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Physics simulation failed" },
      { status: 400 },
    );
  }
}
