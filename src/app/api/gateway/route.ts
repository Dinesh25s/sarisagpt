import { NextRequest, NextResponse } from "next/server";
import {
  CORE_ROUTING_MODES,
  routeWithSarisaCore,
  type CoreRoutingMode,
  queryPythonBackend,
} from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

export async function GET() {
  const py = await queryPythonBackend<{ status: string; version: string }>("/health", undefined, 1500);
  return NextResponse.json({
    modes: CORE_ROUTING_MODES,
    pythonWorkerConnected: py.ok,
    pythonWorkerStatus: py.ok ? py.data : null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      mode?: CoreRoutingMode;
      pinnedModel?: string | null;
      lowCostMode?: boolean;
      allowRestricted?: boolean;
    };
    const prompt = String(body.prompt || "").trim();
    if (!prompt) {
      return NextResponse.json({ error: "Missing `prompt`." }, { status: 400 });
    }

    const decision = routeWithSarisaCore({
      prompt,
      mode: body.mode || "auto",
      pinnedModel: body.pinnedModel ?? null,
      lowCostMode: body.lowCostMode ?? true,
      allowRestricted: body.allowRestricted ?? false,
    });

    return NextResponse.json({ decision });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gateway routing error" },
      { status: 500 },
    );
  }
}
