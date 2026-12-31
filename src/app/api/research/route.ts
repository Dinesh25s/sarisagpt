import { NextRequest, NextResponse } from "next/server";
import { queryPythonBackend } from "@/lib/sarisa-core";
import { runLiveScholarlySearch } from "@/lib/research-engine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      direct?: boolean;
      query?: string;
      limitPerSource?: number;
      sources?: Array<"arxiv" | "openalex" | "crossref" | "semantic_scholar">;
    };
    const query = String(body.query || "").trim();
    if (!query) {
      return NextResponse.json(
        { error: "Research query is required." },
        { status: 400 },
      );
    }

    const py = body.direct
      ? { ok: false, data: undefined }
      : await queryPythonBackend<Record<string, unknown>>(
          "/v1/research/search",
          { method: "POST", body: JSON.stringify(body) },
          8000,
        );
    if (py.ok) {
      return NextResponse.json({
        engine: "python-research-worker",
        ...py.data,
      });
    }

    const result = await runLiveScholarlySearch({
      query,
      limitPerSource: body.limitPerSource,
      sources: body.sources,
    });
    return NextResponse.json({ engine: "nextjs-live-scholarly", ...result });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Research engine error",
      },
      { status: 500 },
    );
  }
}
