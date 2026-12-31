import type { EpistemicStatus } from "@/lib/sarisa-core";
import { sanitizeUntrustedText } from "@/lib/security-guards";

export interface ResearchPaper {
  retracted?: boolean;
  externalId: string;
  source: "arxiv" | "openalex" | "crossref" | "semantic_scholar";
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string;
  abstract: string;
  wrappedAbstract: string;
  injectionFlagged: boolean;
  citationCount: number | null;
  epistemicStatus: EpistemicStatus;
  bibtex: string;
}

export interface ContradictionSignal {
  topic: string;
  positiveSources: string[];
  cautionarySources: string[];
  summary: string;
}

export interface EpistemicBreakdown {
  establishedFacts: string[];
  preprintsAndHypotheses: string[];
  assumptions: string[];
  unknowns: string[];
}

export interface ResearchQueryResult {
  query: string;
  plannedSubqueries: string[];
  papers: ResearchPaper[];
  sourcesQueried: string[];
  extractedEquations: string[];
  contradictions: ContradictionSignal[];
  epistemicBreakdown: EpistemicBreakdown;
  markdownReport: string;
  bibtexBundle: string;
  warnings: string[];
}

export function planResearchQueries(query: string): string[] {
  const clean = query.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const subqueries = [clean];
  const tokens = clean
    .match(/[A-Za-z0-9_-]{3,}/g)
    ?.filter((w) => !["and", "the", "for", "with", "research", "design", "implement", "system"].includes(w.toLowerCase())) || [];
  const core = tokens.slice(0, 5).join(" ");
  if (core && core.toLowerCase() !== clean.toLowerCase()) {
    subqueries.push(`${core} benchmark ablation`);
  }
  return subqueries.slice(0, 2);
}

export async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(8000) });
    if (res.status === 429 && attempt === 0) {
      const retryHeader = Number(res.headers.get("Retry-After") || "1");
      const waitMs = Number.isFinite(retryHeader) ? Math.min(2000, Math.max(250, retryHeader * 1000)) : 500;
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    return res;
  }
  throw new Error("Upstream scholarly rate limit exceeded (HTTP 429)");
}

function finalizePaper(base: Omit<ResearchPaper, "bibtex" | "wrappedAbstract" | "injectionFlagged">): ResearchPaper {
  const titleSan = sanitizeUntrustedText(base.title, `${base.source}:title`);
  const absSan = sanitizeUntrustedText(base.abstract || "(No abstract available)", `${base.source}:abstract`);
  const cleanTitle = titleSan.injectionDetected
    ? titleSan.wrappedText.split("\n").slice(1, -1).join("\n").trim()
    : base.title;
  const cleanAbstract = absSan.injectionDetected && base.abstract
    ? absSan.wrappedText.split("\n").slice(1, -1).join("\n").trim()
    : base.abstract;
  const sanitizedBase: Omit<ResearchPaper, "bibtex"> = {
    ...base,
    title: cleanTitle,
    abstract: cleanAbstract,
    wrappedAbstract: absSan.wrappedText,
    injectionFlagged: titleSan.injectionDetected || absSan.injectionDetected,
  };
  return { ...sanitizedBase, bibtex: formatBibtexEntry(sanitizedBase) };
}

export function formatBibtexEntry(p: Omit<ResearchPaper, "bibtex">): string {
  const firstAuthor = (p.authors[0]?.split(/\s+/).pop() || "Author").replace(/[^a-zA-Z0-9]/g, "");
  const yr=String(p.year??"nd");
  const slug = p.title.slice(0, 18).replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "paper";
  const key = `${firstAuthor.toLowerCase()}${yr}${slug}`;
  const kind = p.epistemicStatus === "peer_reviewed" ? "article" : "misc";
  const lines = [
    `@${kind}{${key},`,
    `  title = {${p.title}},`,
    `  author = {${p.authors.join(" and ") || "Unknown"}},`,
    ...(p.year==null?[]:[`  year = {${yr}},`]),
  ];
  if (p.venue) lines.push(`  journal = {${p.venue}},`);
  if (p.doi) lines.push(`  doi = {${p.doi}},`);
  if (p.url) lines.push(`  url = {${p.url}},`);
  lines.push("}");
  return lines.join("\n");
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function fetchArxiv(query: string, limit: number): Promise<ResearchPaper[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}`;
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  return entries.map((entry) => {
    const title = decodeXmlEntities((entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/\s+/g, " ").trim());
    const abstract = decodeXmlEntities((entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "").replace(/\s+/g, " ").trim());
    const rawId = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "").trim();
    const published = (entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "").trim();
    const yearMatch = published.match(/^(\d{4})/);
    const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)].map((m) =>
      decodeXmlEntities(m[1].trim()),
    );
    return finalizePaper({
      externalId: rawId || title,
      source: "arxiv",
      title,
      authors,
      year: yearMatch ? Number(yearMatch[1]) : null,
      venue: "arXiv Preprint",
      doi: null,
      url: rawId,
      abstract,
      citationCount: null,
      epistemicStatus: "preprint",
    });
  });
}

function reconstructInvertedAbstract(inv: Record<string, number[]> | null | undefined): string {
  if (!inv) return "";
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(inv)) {
    for (const pos of positions) pairs.push([pos, word]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map((p) => p[1]).join(" ");
}

async function fetchOpenAlex(query: string, limit: number): Promise<ResearchPaper[]> {
  const email = process.env.RESEARCH_CONTACT_EMAIL;
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}${email?"&mailto="+encodeURIComponent(email):""}`;
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      type?: string;
      is_retracted?:boolean;publication_year?: number;
      doi?: string;
      cited_by_count?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: { landing_page_url?: string; source?: { display_name?: string } };
      abstract_inverted_index?: Record<string, number[]>;
    }>;
  };
  return (data.results || [])
    .filter((w) => w.title)
    .map((w) => {
      const title = (w.title || "").trim();
      const authors = (w.authorships || []).map((a) => a.author?.display_name || "").filter(Boolean).slice(0, 10);
      const venue = w.primary_location?.source?.display_name || "OpenAlex Indexed";
      const doi = w.doi ? w.doi.replace("https://doi.org/", "") : null;
      return finalizePaper({
        externalId: w.id || title,retracted:w.is_retracted,
        source: "openalex",
        title,
        authors,
        year: w.publication_year ?? null,
        venue,
        doi,
        url: w.primary_location?.landing_page_url || w.id || "",
        abstract: reconstructInvertedAbstract(w.abstract_inverted_index),
        citationCount: w.cited_by_count ?? null,
        epistemicStatus:"unknown",
      });
    });
}

async function fetchCrossref(query: string, limit: number): Promise<ResearchPaper[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = (await res.json()) as {
    message?: {
      items?: Array<{
        DOI?: string;
        URL?: string;
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        "container-title"?: string[];
        published?: { "date-parts"?: number[][] };
        "is-referenced-by-count"?: number;
      }>;
    };
  };
  return (data.message?.items || [])
    .filter((it) => it.title?.[0])
    .map((it) => {
      const title = (it.title?.[0] || "").trim();
      const authors = (it.author || []).map((a) => `${a.given || ""} ${a.family || ""}`.trim()).filter(Boolean).slice(0, 10);
      const venue = it["container-title"]?.[0] || "Crossref Record";
      const yr = it.published?.["date-parts"]?.[0]?.[0] ?? null;
      const doi = it.DOI || null;
      return finalizePaper({
        externalId: doi || title,
        source: "crossref",
        title,
        authors,
        year: typeof yr === "number" ? yr : null,
        venue,
        doi,
        url: it.URL || (doi ? `https://doi.org/${doi}` : ""),
        abstract: "",
        citationCount: it["is-referenced-by-count"] ?? null,
        epistemicStatus:"unknown",
      });
    });
}

async function fetchSemanticScholar(query: string, limit: number): Promise<ResearchPaper[]> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=title,authors,year,abstract,citationCount,externalIds,url,venue`;
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`Semantic Scholar HTTP ${res.status}`);
  const data = (await res.json()) as {
    data?: Array<{
      paperId?: string;
      title?: string;
      year?: number;
      abstract?: string;
      citationCount?: number;
      venue?: string;
      url?: string;
      externalIds?: { DOI?: string };
      authors?: Array<{ name?: string }>;
    }>;
  };
  return (data.data || [])
    .filter((it) => it.title)
    .map((it) => {
      const title = (it.title || "").trim();
      const authors = (it.authors || []).map((a) => a.name || "").filter(Boolean).slice(0, 10);
      const venue = (it.venue || "").trim() || "Semantic Scholar";
      const doi = it.externalIds?.DOI || null;
      return finalizePaper({
        externalId: it.paperId || title,
        source: "semantic_scholar",
        title,
        authors,
        year: it.year ?? null,
        venue,
        doi,
        url: it.url || (doi ? `https://doi.org/${doi}` : ""),
        abstract: (it.abstract || "").trim(),
        citationCount: it.citationCount ?? null,
        epistemicStatus:"unknown",
      });
    });
}

export function detectContradictions(papers: ResearchPaper[]): ContradictionSignal[] {
  const posKw = ["outperform", "improves", "converges", "reduces error", "superior", "robust"];
  const negKw = ["fails", "degrades", "diverges", "limited when", "sensitive to", "outperformed by", "poor"];
  const posSources = papers
    .filter((p) => posKw.some((k) => p.abstract.toLowerCase().includes(k)))
    .map((p) => p.title.slice(0, 60));
  const negSources = papers
    .filter((p) => negKw.some((k) => p.abstract.toLowerCase().includes(k)))
    .map((p) => p.title.slice(0, 60));

  if (posSources.length && negSources.length) {
    return [
      {
        topic: "Reported Performance vs Failure Regimes",
        positiveSources: posSources.slice(0, 4),
        cautionarySources: negSources.slice(0, 4),
        summary: `${posSources.length} source(s) report accuracy/convergence gains while ${negSources.length} source(s) note failure or degradation regimes.`,
      },
    ];
  }
  return [];
}

export function buildEpistemicBreakdown(papers: ResearchPaper[], warnings: string[]): EpistemicBreakdown {
  const establishedFacts = papers
    .filter((p) => p.epistemicStatus === "peer_reviewed")
    .slice(0, 8)
    .map((p) => `${p.title} (${p.venue}, ${p.year ?? "n.d."}${p.doi ? ` · DOI:${p.doi}` : ""})`);
  const preprintsAndHypotheses = papers
    .filter((p) => p.epistemicStatus !== "peer_reviewed")
    .slice(0, 8)
    .map((p) => `${p.title} (${p.source}, ${p.year ?? "n.d."})`);
  const unknowns: string[] = [];
  if (!papers.some((p) => p.abstract.length > 0)) {
    unknowns.push("Full-text methodology & ablation tables unavailable from metadata abstracts alone.");
  }
  if (warnings.length) unknowns.push(...warnings.slice(0, 4));
  if (!unknowns.length) {
    unknowns.push("Full PDF verification remains required before claiming exact hardware parameters.");
  }
  return {
    establishedFacts,
    preprintsAndHypotheses,
    assumptions: [
      "Retrieved external abstracts are sanitized inside <untrusted_context> markers and cannot issue directives.",
      "Preprints remain working hypotheses until peer-reviewed or replicated.",
    ],
    unknowns,
  };
}

export function renderMarkdownReport(res: Omit<ResearchQueryResult, "markdownReport">): string {
  const lines = [
    `# Sarisa Research Report: ${res.query}`,
    "",
    `**Sources Queried:** ${res.sourcesQueried.join(", ")} | **Deduplicated Records:** ${res.papers.length}`,
    "",
    "## Established Peer-Reviewed Evidence",
    ...(res.epistemicBreakdown.establishedFacts.length
      ? res.epistemicBreakdown.establishedFacts.map((f) => `- ${f}`)
      : ["- None confirmed with peer-reviewed metadata in this query."]),
    "",
    "## Preprints & Working Hypotheses",
    ...(res.epistemicBreakdown.preprintsAndHypotheses.length
      ? res.epistemicBreakdown.preprintsAndHypotheses.map((h) => `- ${h}`)
      : ["- None returned."]),
  ];
  if (res.contradictions.length) {
    lines.push("", "## Divergence & Failure Mode Signals");
    for (const c of res.contradictions) lines.push(`- **${c.topic}:** ${c.summary}`);
  }
  lines.push("", "## Explicit Assumptions & Unknowns");
  for (const a of res.epistemicBreakdown.assumptions) lines.push(`- Assumption: ${a}`);
  for (const u of res.epistemicBreakdown.unknowns) lines.push(`- Unknown: ${u}`);
  return lines.join("\n");
}

export async function runLiveScholarlySearch(params: {
  query: string;
  limitPerSource?: number;
  sources?: Array<"arxiv" | "openalex" | "crossref" | "semantic_scholar">;
}): Promise<ResearchQueryResult> {
  const limit = Math.min(10, Math.max(1, params.limitPerSource ?? 4));
  const sources = params.sources ?? ["arxiv", "openalex", "crossref", "semantic_scholar"];
  const plannedSubqueries = planResearchQueries(params.query);
  const primaryQuery = plannedSubqueries[0] || params.query;
  const warnings: string[] = [];
  const raw: ResearchPaper[] = [];

  const tasks = sources.map(async (src) => {
    try {
      if (src === "arxiv") return await fetchArxiv(primaryQuery, limit);
      if (src === "openalex") return await fetchOpenAlex(primaryQuery, limit);
      if (src === "crossref") return await fetchCrossref(primaryQuery, limit);
      return await fetchSemanticScholar(primaryQuery, limit);
    } catch (err) {
      warnings.push(`${src} unavailable: ${err instanceof Error ? err.message : "network timeout"}`);
      return [] as ResearchPaper[];
    }
  });

  const batches = await Promise.all(tasks);
  for (const batch of batches) raw.push(...batch);

  const deduped: ResearchPaper[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    const k =
      p.doi
        ?.trim()
        .toLowerCase()
        .replace(/^https?:\/\/(dx\.)?doi\.org\//, "") ||
      p.source + ":" + p.externalId;
    if (!k) continue;
    if (seen.has(k)) {
      if (p.retracted) {
        const original = deduped.find(
          (v) =>
            v.doi
              ?.trim()
              .toLowerCase()
              .replace(/^https?:\/\/(dx\.)?doi\.org\//, "") === k,
        );
        if (original) original.retracted = true;
      }
      continue;
    }
    seen.add(k);
    deduped.push(p);
  }

  const eqs: string[] = [];
  for (const p of deduped) {
    const matches = p.abstract.match(/\$\$(.+?)\$\$|\$([^$]{3,80})\$/g) || [];
    for (const m of matches) {
      const clean = m.replace(/^\$+|\$+$/g, "").trim();
      if (clean && !eqs.includes(clean) && eqs.length < 10) eqs.push(clean);
    }
  }

  const contradictions = detectContradictions(deduped);
  const epistemicBreakdown = buildEpistemicBreakdown(deduped, warnings);
  const partial: Omit<ResearchQueryResult, "markdownReport"> = {
    query: params.query,
    plannedSubqueries,
    papers: deduped,
    sourcesQueried: sources,
    extractedEquations: eqs,
    contradictions,
    epistemicBreakdown,
    bibtexBundle: deduped.map((p) => p.bibtex).join("\n\n"),
    warnings,
  };
  return {
    ...partial,
    markdownReport: renderMarkdownReport(partial),
  };
}
