import type { KnowledgeChunk } from "./knowledge-base";
import { sanitizeUntrustedText } from "./security-guards";

export interface OcrDocumentChunk {
  id: string;
  docId: string;
  filename: string;
  collection?: string;
  sha256?: string;
  version?: number;
  tags?: string[];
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
  collection?: string;
  version?: number;
  url?: string;
  text: string;
  wrappedText?: string;
  injectionDetected?: boolean;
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
    .normalize("NFC").replace(/[^\p{L}\p{N}\p{M}_+.-]+/gu, " ")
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

/** Deterministic FNV-1a hex digest usable cleanly in browser + Node + Edge. */
export function computeContentFingerprint(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function chunkDocumentText(params: {
  docId: string;
  filename: string;
  collection?: string;
  version?: number;
  tags?: string[];
  pages: Array<{ page: number; text: string; confidence?: number }>;
  chunkSize?: number;
  overlap?: number;
}): OcrDocumentChunk[] {
  const chunkSize = params.chunkSize ?? 900;
  const overlap = params.overlap ?? 160;
  const chunks: OcrDocumentChunk[] = [];
  const createdAt = new Date().toISOString();
  const fullJoined = params.pages.map((p) => p.text).join("\n");
  const digest = computeContentFingerprint(fullJoined);

  for (const p of params.pages) {
    const clean = p.text.replace(/\s+/g, " ").trim();
    if (!clean) continue;

    if (clean.length <= chunkSize) {
      chunks.push({
        id: `${params.docId}-p${p.page}-c0`,
        docId: params.docId,
        filename: params.filename,
        collection: params.collection || "default",
        sha256: digest,
        version: params.version ?? 1,
        tags: params.tags ?? [],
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
          collection: params.collection || "default",
          sha256: digest,
          version: params.version ?? 1,
          tags: params.tags ?? [],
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

export function deduplicateAndVersionChunks(
  existingChunks: OcrDocumentChunk[],
  incomingChunks: OcrDocumentChunk[],
): { merged: OcrDocumentChunk[]; duplicateSkipped: boolean; assignedVersion: number } {
  if (!incomingChunks.length) {
    return { merged: existingChunks, duplicateSkipped: true, assignedVersion: 1 };
  }
  const targetFile = incomingChunks[0].filename;
  const targetCollection = incomingChunks[0].collection || "default";
  const targetHash = incomingChunks[0].sha256;

  const sameFileChunks = existingChunks.filter(
    (c) => c.filename === targetFile && (c.collection || "default") === targetCollection,
  );
  if (sameFileChunks.some((c) => c.sha256 && targetHash && c.sha256 === targetHash)) {
    return {
      merged: existingChunks,
      duplicateSkipped: true,
      assignedVersion: sameFileChunks[0].version ?? 1,
    };
  }
  const maxVer = sameFileChunks.reduce((acc, c) => Math.max(acc, c.version ?? 1), 0);
  const nextVer = maxVer + 1;
  const stamped = incomingChunks.map((c) => ({ ...c, version: nextVer }));
  return {
    merged: [...existingChunks, ...stamped],
    duplicateSkipped: false,
    assignedVersion: nextVer,
  };
}

export function exportOcrChunksAsJson(chunks: OcrDocumentChunk[], collection?: string): string {
  const filtered = collection
    ? chunks.filter((c) => (c.collection || "default") === collection)
    : chunks;
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      collection: collection || "all",
      chunkCount: filtered.length,
      chunks: filtered,
    },
    null,
    2,
  );
}

/**
 * Hybrid BM25 + Cosine Vector Similarity fused with Reciprocal Rank Fusion (RRF) + metadata filter & reranker.
 */
export function hybridSearchCorpus(params: {
  query: string;
  chunks: KnowledgeChunk[];
  ocrChunks?: OcrDocumentChunk[];
  queryEmbedding?: number[];
  domainFilter?: string;
  collectionFilter?: string;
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
    collection?: string;
    version?: number;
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
    if (
      params.collectionFilter &&
      params.collectionFilter !== "all" &&
      (o.collection || "default") !== params.collectionFilter
    ) {
      continue;
    }
    allDocs.push({
      id: o.id,
      title: `${o.filename} (Page ${o.page} · v${o.version ?? 1})`,
      sourceLabel: `OCR RAG · ${o.collection || "default"} · ${o.filename}`,
      category: "ocr_document",
      domain: "ocr",
      collection: o.collection || "default",
      version: o.version ?? 1,
      text: o.text,
      searchable: `${o.filename} ${(o.tags || []).join(" ")} ${o.text}`,
      embedding: o.embedding,
      page: o.page,
    });
  }

  if (allDocs.length === 0) return [];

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

    if (doc.title.toLowerCase().includes(qLower) && qLower.length > 3) score += 4.5;
    if (doc.text.toLowerCase().includes(qLower) && qLower.length > 5) score += 2.0;
    if (doc.category === "ocr_document" && /(pdf|ocr|document|file|uploaded|image|datasheet|scan)/i.test(params.query)) {
      score += 3.0;
    }
    if (doc.version) score += doc.version * 0.05;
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

  const hasVectors = Boolean(params.queryEmbedding?.length && allDocs.some((d) => d.embedding?.length));
  const vectorRanked = hasVectors
    ? allDocs
        .filter((d) => d.embedding?.length)
        .map((doc) => ({ doc, sim: cosineSimilarity(params.queryEmbedding!, doc.embedding!) }))
        .filter((x) => x.sim > 0.15)
        .sort((a, b2) => b2.sim - a.sim)
        .slice(0, Math.max(topK * 3, 20))
    : [];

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

  return Array.from(rrfScores.values())
    .sort((a, b2) => b2.score - a.score)
    .slice(0, topK)
    .map((x) => {
      const san = sanitizeUntrustedText(x.doc.text, x.doc.sourceLabel);
      return {
        id: x.doc.id,
        title: x.doc.title,
        sourceLabel: x.doc.sourceLabel,
        category: x.doc.category,
        domain: x.doc.domain,
        collection: x.doc.collection,
        version: x.doc.version,
        url: x.doc.url,
        text: x.doc.text,
        wrappedText: san.wrappedText,
        injectionDetected: san.injectionDetected,
        score: Number(x.score.toFixed(4)),
        matchedBy:
          x.hasVec && x.hasBm25
            ? ("hybrid_rrf" as const)
            : x.hasVec
            ? ("semantic_vector" as const)
            : ("bm25" as const),
        page: x.doc.page,
      };
    });
}
