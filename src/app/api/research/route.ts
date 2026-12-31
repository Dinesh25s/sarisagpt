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

    if(body.direct)return NextResponse.json({engine:"nextjs-live-scholarly",...await runLiveScholarlySearch({query,limitPerSource:body.limitPerSource,sources:body.sources})});
    const py = await queryPythonBackend<{
      query?: string;
      planned_subqueries?: string[];
      papers?: Array<Record<string, unknown>>;
      sources_queried?: string[];
      extracted_equations?: string[];
      contradictions?: Array<Record<string, unknown>>;
      epistemic_breakdown?: Record<string, string[]>;
      markdown_report?: string;
      bibtex_bundle?: string;
      warnings?: string[];
    }>(
      "/v1/research/search",
      {
        method: "POST",
        body: JSON.stringify({
          query,
          limit_per_source: body.limitPerSource ?? 4,
          sources: body.sources ?? null,
        }),
      },
      10000,
    );
    if (py.ok) {
      const normPapers = (py.data.papers || []).map((p) => ({
        externalId: p.external_id,
        source: p.source,
        title: p.title,
        authors: p.authors,
        year: p.year,
        venue: p.venue,
        doi: p.doi,
        url: p.url,
        abstract: p.abstract,
        wrappedAbstract: p.wrapped_abstract,
        injectionFlagged: p.injection_flagged,
        citationCount: p.citation_count,
        epistemicStatus: p.epistemic_status,
        bibtex: p.bibtex,
      }));
      const eb = py.data.epistemic_breakdown || {};
      const normContradictions = (py.data.contradictions || []).map((c) => ({
        topic: c.topic,
        positiveSources: c.positive_sources,
        cautionarySources: c.cautionary_sources,
        summary: c.summary,
      }));
      return NextResponse.json({
        engine: "python-research-worker",
        query: py.data.query || query,
        plannedSubqueries: py.data.planned_subqueries || [],
        papers: normPapers,
        sourcesQueried: py.data.sources_queried || [],
        extractedEquations: py.data.extracted_equations || [],
        contradictions: normContradictions,
        epistemicBreakdown: {
          establishedFacts: eb.established_facts || [],
          preprintsAndHypotheses: eb.preprints_and_hypotheses || [],
          assumptions: eb.assumptions || [],
          unknowns: eb.unknowns || [],
        },
        markdownReport: py.data.markdown_report || "",
        bibtexBundle: py.data.bibtex_bundle || "",
        warnings: py.data.warnings || [],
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
