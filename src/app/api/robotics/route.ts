import { NextRequest, NextResponse } from "next/server";
import {
  inspectUrdfXml,
  runEkfPrecisionLandingTs,
  type EkfLandingParams,
} from "@/lib/ekf-precision-landing";
import { queryPythonBackend } from "@/lib/sarisa-core";
import { checkPhysicalActuationAllowed } from "@/lib/security-guards";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "ekf_landing" | "urdf" | "actuation_check";
      params?: EkfLandingParams;
      urdfXml?: string;
      humanApproved?: boolean;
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

    const py = await queryPythonBackend<Record<string, unknown>>(
      "/v1/robotics/ekf-landing",
      { method: "POST", body: JSON.stringify(body.params || {}) },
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
