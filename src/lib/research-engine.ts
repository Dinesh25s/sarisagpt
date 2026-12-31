import type { EpistemicStatus } from "@/lib/sarisa-core";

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
  citationCount: number | null;
  epistemicStatus: EpistemicStatus;
  bibtex: string;
}

export interface ResearchQueryResult {
  query: string;
  papers: ResearchPaper[];
  sourcesQueried: string[];
  extractedEquations: string[];
  bibtexBundle: string;
  warnings: string[];
}

export function formatBibtexEntry(p: Omit<ResearchPaper, "bibtex">): string {
  const firstAuthor = (p.authors[0]?.split(/\s+/).pop() || "Author").replace(
    /[^a-zA-Z0-9]/g,
    "",
  );
  const yr = String(p.year ?? "nd");
  const slug =
    p.title
      .slice(0, 18)
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase() || "paper";
  const key = `${firstAuthor.toLowerCase()}${yr}${slug}`;
  const kind = p.epistemicStatus === "peer_reviewed" ? "article" : "misc";
  const lines = [
    `@${kind}{${key},`,
    `  title = {${p.title}},`,
    `  author = {${p.authors.join(" and ") || "Unknown"}},`,
    ...(p.year == null ? [] : [`  year = {${yr}},`]),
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

async function fetchArxiv(
  query: string,
  limit: number,
): Promise<ResearchPaper[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  return entries.map((entry) => {
    const title = decodeXmlEntities(
      (entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "")
        .replace(/\s+/g, " ")
        .trim(),
    );
    const abstract = decodeXmlEntities(
      (entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "")
        .replace(/\s+/g, " ")
        .trim(),
    );
    const rawId = (entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "").trim();
    const published = (
      entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || ""
    ).trim();
    const yearMatch = published.match(/^(\d{4})/);
    const authors = [
      ...entry.matchAll(
        /<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g,
      ),
    ].map((m) => decodeXmlEntities(m[1].trim()));
    const base: Omit<ResearchPaper, "bibtex"> = {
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
    };
    return { ...base, bibtex: formatBibtexEntry(base) };
  });
}

function reconstructInvertedAbstract(
  inv: Record<string, number[]> | null | undefined,
): string {
  if (!inv) return "";
  const pairs: Array<[number, string]> = [];
  for (const [word, positions] of Object.entries(inv)) {
    for (const pos of positions) pairs.push([pos, word]);
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map((p) => p[1]).join(" ");
}

async function fetchOpenAlex(
  query: string,
  limit: number,
): Promise<ResearchPaper[]> {
  const email = process.env.RESEARCH_CONTACT_EMAIL;
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}${email ? "&mailto=" + encodeURIComponent(email) : ""}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      type?: string;
      is_retracted?: boolean;
      publication_year?: number;
      doi?: string;
      cited_by_count?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      primary_location?: {
        landing_page_url?: string;
        source?: { display_name?: string };
      };
      abstract_inverted_index?: Record<string, number[]>;
    }>;
  };
  return (data.results || [])
    .filter((w) => w.title)
    .map((w) => {
      const title = (w.title || "").trim();
      const authors = (w.authorships || [])
        .map((a) => a.author?.display_name || "")
        .filter(Boolean)
        .slice(0, 10);
      const venue =
        w.primary_location?.source?.display_name || "OpenAlex Indexed";
      const doi = w.doi ? w.doi.replace("https://doi.org/", "") : null;
      const base: Omit<ResearchPaper, "bibtex"> = {
        externalId: w.id || title,
        retracted: w.is_retracted,
        source: "openalex",
        title,
        authors,
        year: w.publication_year ?? null,
        venue,
        doi,
        url: w.primary_location?.landing_page_url || w.id || "",
        abstract: reconstructInvertedAbstract(w.abstract_inverted_index),
        citationCount: w.cited_by_count ?? null,
        epistemicStatus: "unknown",
      };
      return { ...base, bibtex: formatBibtexEntry(base) };
    });
}

async function fetchCrossref(
  query: string,
  limit: number,
): Promise<ResearchPaper[]> {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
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
      const authors = (it.author || [])
        .map((a) => `${a.given || ""} ${a.family || ""}`.trim())
        .filter(Boolean)
        .slice(0, 10);
      const venue = it["container-title"]?.[0] || "Crossref Record";
      const yr = it.published?.["date-parts"]?.[0]?.[0] ?? null;
      const doi = it.DOI || null;
      const base: Omit<ResearchPaper, "bibtex"> = {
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
        epistemicStatus: "unknown",
      };
      return { ...base, bibtex: formatBibtexEntry(base) };
    });
}

async function fetchSemanticScholar(
  query: string,
  limit: number,
): Promise<ResearchPaper[]> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${limit}&fields=title,authors,year,abstract,citationCount,externalIds,url,venue`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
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
      const authors = (it.authors || [])
        .map((a) => a.name || "")
        .filter(Boolean)
        .slice(0, 10);
      const venue = (it.venue || "").trim() || "Semantic Scholar";
      const doi = it.externalIds?.DOI || null;
      const base: Omit<ResearchPaper, "bibtex"> = {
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
        epistemicStatus: "unknown",
      };
      return { ...base, bibtex: formatBibtexEntry(base) };
    });
}

export async function runLiveScholarlySearch(params: {
  query: string;
  limitPerSource?: number;
  sources?: Array<"arxiv" | "openalex" | "crossref" | "semantic_scholar">;
}): Promise<ResearchQueryResult> {
  const limit = Math.min(10, Math.max(1, params.limitPerSource ?? 4));
  const sources = params.sources?.length
    ? [...new Set(params.sources)]
    : ["arxiv", "openalex", "crossref", "semantic_scholar"];
  const warnings: string[] = [];
  const raw: ResearchPaper[] = [];

  const tasks = sources.map(async (src) => {
    try {
      if (src === "arxiv") return await fetchArxiv(params.query, limit);
      if (src === "openalex") return await fetchOpenAlex(params.query, limit);
      if (src === "crossref") return await fetchCrossref(params.query, limit);
      if (src !== "semantic_scholar") throw Error("Unknown provider");
      return await fetchSemanticScholar(params.query, limit);
    } catch (err) {
      warnings.push(
        `${src} unavailable: ${err instanceof Error ? err.message : "network timeout"}`,
      );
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

  return {
    query: params.query,
    papers: deduped,
    sourcesQueried: sources,
    extractedEquations: eqs,
    bibtexBundle: deduped.map((p) => p.bibtex).join("\n\n"),
    warnings,
  };
}
