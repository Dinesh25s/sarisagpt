import { NextRequest, NextResponse } from "next/server";
import { queryPythonBackend } from "@/lib/sarisa-core";
import {
  exportVerifiedDatasetJsonl,
  runTypeScriptSarisaBench,
  type SarisaBenchCase,
} from "@/lib/sarisabench";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "run" | "export_jsonl";
      domains?: Array<SarisaBenchCase["domain"]>;
      optedIn?: boolean;
      records?: Array<{ prompt: string; verifiedResponse: string; domain: string }>;
    };

    if (body.action === "export_jsonl") {
      const jsonl = exportVerifiedDatasetJsonl(body.records || [], Boolean(body.optedIn));
      return NextResponse.json({
        jsonl,
        lines: jsonl ? jsonl.split("\n").length : 0,
      });
    }

    const py = await queryPythonBackend<Record<string, unknown>>(
      "/v1/bench/run",
      { method: "POST", body: JSON.stringify(body.domains || null) },
      12_000,
    );
    if (py.ok) {
      return NextResponse.json({ engine: "python-sarisabench", ...py.data });
    }

    const report = runTypeScriptSarisaBench(body.domains);
    return NextResponse.json({ engine: "nextjs-sarisabench", ...report });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Benchmark execution error" },
      { status: 400 },
    );
  }
}
