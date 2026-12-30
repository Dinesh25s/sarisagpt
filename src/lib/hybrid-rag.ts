import type { KnowledgeChunk } from "./knowledge-base";

export interface OcrDocumentChunk {
  id: string;
  docId: string;
  filename: string;
  page: number;
  text: string;
  confidence?: number;
  embedding?: number[];
  createdAt: string;
}

export interface RankedSearchResult {
  id: string;
  title: string;
  sourceLabel: string;
  category: string;
  domain: string;
  url?: string;
  text: string;
  score: number;
  matchedBy: "hybrid_rrf" | "bm25" | "semantic_vector";
  page?: number;
}

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "for", "with", "in", "on", "to", "of", "is",
  "are", "how", "what", "why", "can", "you", "my", "me", "i", "it", "this",
  "that", "from", "by", "as", "at", "be", "do", "does", "use", "about",
]);

export function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_+.-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function chunkDocumentText(params: {
  docId: string;
  filename: string;
  pages: Array<{ page: number; text: string; confidence?: number }>;
  chunkSize?: number;
  overlap?: number;
}): OcrDocumentChunk[] {
  const chunkSize = params.chunkSize ?? 900;
  const overlap = params.overlap ?? 160;
  const chunks: OcrDocumentChunk[] = [];
  const createdAt = new Date().toISOString();

  for (const p of params.pages) {
    const clean = p.text.replace(/\s+/g, " ").trim();
    if (!clean) continue;

    if (clean.length <= chunkSize) {
      chunks.push({
        id: `${params.docId}-p${p.page}-c0`,
        docId: params.docId,
        filename: params.filename,
        page: p.page,
        text: clean,
        confidence: p.confidence,
        createdAt,
      });
      continue;
    }

    let start = 0;
    let idx = 0;
    while (start < clean.length) {
      const end = Math.min(clean.length, start + chunkSize);
      const slice = clean.slice(start, end).trim();
      if (slice.length > 20) {
        chunks.push({
          id: `${params.docId}-p${p.page}-c${idx}`,
          docId: params.docId,
          filename: params.filename,
          page: p.page,
          text: slice,
          confidence: p.confidence,
          createdAt,
        });
      }
      if (end >= clean.length) break;
      start = Math.max(start + 1, end - overlap);
      idx += 1;
    }
  }
  return chunks;
}

/**
 * Hybrid BM25 + Cosine Vector Similarity fused with Reciprocal Rank Fusion (RRF).
 */
export function hybridSearchCorpus(params: {
  query: string;
  chunks: KnowledgeChunk[];
  ocrChunks?: OcrDocumentChunk[];
  queryEmbedding?: number[];
  domainFilter?: string;
  topK?: number;
}): RankedSearchResult[] {
  const topK = params.topK ?? 8;
  const queryTokens = tokenize(params.query);
  const allDocs: Array<{
    id: string;
    title: string;
    sourceLabel: string;
    category: string;
    domain: string;
    url?: string;
    text: string;
    searchable: string;
    embedding?: number[];
    page?: number;
  }> = [];

  for (const c of params.chunks) {
    if (
      params.domainFilter &&
      params.domainFilter !== "all" &&
      c.domain !== params.domainFilter &&
      c.category !== "dinesh_project" &&
      c.category !== "freelance_package"
    ) {
      continue;
    }
    allDocs.push({
      id: c.id,
      title: c.title,
      sourceLabel: c.sourceLabel,
      category: c.category,
      domain: c.domain,
      url: c.url,
      text: c.text,
      searchable: `${c.title} ${c.tags.join(" ")} ${c.text}`,
    });
  }

  for (const o of params.ocrChunks ?? []) {
    allDocs.push({
      id: o.id,
      title: `${o.filename} (Page ${o.page})`,
      sourceLabel: `OCR RAG · ${o.filename}`,
      category: "ocr_document",
      domain: "ocr",
      text: o.text,
      searchable: `${o.filename} ${o.text}`,
      embedding: o.embedding,
      page: o.page,
    });
  }

  if (allDocs.length === 0) return [];

  // BM25 scoring
  const N = allDocs.length;
  const tokenizedDocs = allDocs.map((d) => tokenize(d.searchable));
  const avgLen = tokenizedDocs.reduce((acc, t) => acc + t.length, 0) / Math.max(1, N);

  const df = new Map<string, number>();
  for (const tok of queryTokens) {
    let count = 0;
    for (const dt of tokenizedDocs) {
      if (dt.includes(tok)) count += 1;
    }
    df.set(tok, count);
  }

  const k1 = 1.5;
  const b = 0.75;
  const qLower = params.query.toLowerCase();

  const bm25Scored = allDocs.map((doc, idx) => {
    const dt = tokenizedDocs[idx];
    const tfMap = new Map<string, number>();
    for (const t of dt) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

    let score = 0;
    for (const qt of queryTokens) {
      const freq = tfMap.get(qt) ?? 0;
      if (freq === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
      score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * dt.length) / Math.max(1, avgLen))));
    }

    // Boost exact title / phrase match and Dinesh's working projects when asked personally
    if (doc.title.toLowerCase().includes(qLower) && qLower.length > 3) score += 4.5;
    if (doc.category === "ocr_document" && /(pdf|ocr|document|file|uploaded|image|datasheet|scan)/i.test(params.query)) {
      score += 3.0;
    }
    if (doc.category === "dinesh_project" && /(dinesh|your|my|project|working|arka|skye|x-terminator|elastic|sindoor)/i.test(params.query)) {
      score += 2.2;
    }
    if (doc.category === "freelance_package" && /(freelance|hire|package|audit|sprint|price|cost|quote)/i.test(params.query)) {
      score += 2.5;
    }

    return { doc, score };
  });

  const bm25Ranked = [...bm25Scored]
    .filter((x) => x.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, Math.max(topK * 3, 20));

  // Optional Dense Semantic Vector ranking (Transformers.js embeddings)
  const hasVectors = Boolean(params.queryEmbedding?.length && allDocs.some((d) => d.embedding?.length));
  const vectorRanked = hasVectors
    ? allDocs
        .filter((d) => d.embedding?.length)
        .map((doc) => ({ doc, sim: cosineSimilarity(params.queryEmbedding!, doc.embedding!) }))
        .filter((x) => x.sim > 0.15)
        .sort((a, b2) => b2.sim - a.sim)
        .slice(0, Math.max(topK * 3, 20))
    : [];

  // Reciprocal Rank Fusion
  const rrfScores = new Map<string, { doc: (typeof allDocs)[number]; score: number; hasVec: boolean; hasBm25: boolean }>();
  const RRF_K = 60;

  bm25Ranked.forEach((item, rank) => {
    const prev = rrfScores.get(item.doc.id);
    const add = 1 / (RRF_K + rank + 1) + item.score * 0.01;
    rrfScores.set(item.doc.id, {
      doc: item.doc,
      score: (prev?.score ?? 0) + add,
      hasVec: prev?.hasVec ?? false,
      hasBm25: true,
    });
  });

  vectorRanked.forEach((item, rank) => {
    const prev = rrfScores.get(item.doc.id);
    const add = 1.25 / (RRF_K + rank + 1) + item.sim * 0.05;
    rrfScores.set(item.doc.id, {
      doc: item.doc,
      score: (prev?.score ?? 0) + add,
      hasVec: true,
      hasBm25: prev?.hasBm25 ?? false,
    });
  });

  const merged = Array.from(rrfScores.values())
    .sort((a, b2) => b2.score - a.score)
    .slice(0, topK)
    .map((x) => ({
      id: x.doc.id,
      title: x.doc.title,
      sourceLabel: x.doc.sourceLabel,
      category: x.doc.category,
      domain: x.doc.domain,
      url: x.doc.url,
      text: x.doc.text,
      score: Number(x.score.toFixed(4)),
      matchedBy:
        x.hasVec && x.hasBm25
          ? ("hybrid_rrf" as const)
          : x.hasVec
          ? ("semantic_vector" as const)
          : ("bm25" as const),
      page: x.doc.page,
    }));

  return merged;
}
