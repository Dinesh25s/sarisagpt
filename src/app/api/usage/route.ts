import { NextResponse } from "next/server";
import { getUsageSummary } from "@/lib/usage-ledger";
import { queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

export async function GET() {
  const py = await queryPythonBackend<Record<string, unknown>>("/v1/analytics/usage", undefined, 1500);
  return NextResponse.json({
    serverlessLedger: getUsageSummary(),
    pythonLedger: py.ok ? py.data : null,
    backendConnected: py.ok,
  });
}
