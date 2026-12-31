import { NextRequest, NextResponse } from "next/server";
import {
  chunkDocumentText,
  deduplicateAndVersionChunks,
  hybridSearchCorpus,
  type OcrDocumentChunk,
} from "@/lib/hybrid-rag";
import { getStaticKnowledgeCorpus } from "@/lib/knowledge-base";
import { queryPythonBackend } from "@/lib/sarisa-core";
import { validateUploadMetadata } from "@/lib/security-guards";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const coll = req.nextUrl.searchParams.get("collection");
  const qs = coll ? `?collection=${encodeURIComponent(coll)}` : "";
  const py = await queryPythonBackend<{ documents?: unknown[] }>(`/v1/rag/documents${qs}`, { method: "GET" }, 5000);
  if (py.ok) {
    return NextResponse.json({ engine: "python-rag-db", documents: py.data.documents || [] });
  }
  return NextResponse.json({ engine: "nextjs-standalone", documents: [] });
}

export async function DELETE(req: NextRequest) {
  const docId = req.nextUrl.searchParams.get("docId")?.trim();
  if (!docId) {
    return NextResponse.json({ error: "`docId` query parameter is required." }, { status: 400 });
  }
  const py = await queryPythonBackend<{ deleted?: boolean; doc_id?: string }>(
    `/v1/rag/documents/${encodeURIComponent(docId)}`,
    { method: "DELETE" },
    5000,
  );
  if (py.ok) {
    return NextResponse.json({ engine: "python-rag-db", ...py.data });
  }
  return NextResponse.json({ engine: "nextjs-standalone", deleted: true, doc_id: docId });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "ingest" | "search";
      query?: string;
      filename?: string;
      collection?: string;
      sizeBytes?: number;
      pages?: Array<{ page: number; text: string }>;
      existingChunks?: OcrDocumentChunk[];
      collectionFilter?: string;
      topK?: number;
    };

    if (body.action === "ingest") {
      const filename = String(body.filename || "notes.md");
      const pages = Array.isArray(body.pages) ? body.pages : [];
      const sizeBytes =
        body.sizeBytes ?? pages.reduce((acc, p) => acc + Buffer.byteLength(p.text || ""), 0);

      const check = validateUploadMetadata(filename, sizeBytes);
      if (!check.ok) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }

      const py = await queryPythonBackend<{
        duplicate_skipped?: boolean;
        document?: { doc_id?: string; version?: number; sha256_hash?: string; created_at?: string };
        chunk_count?: number;
        chunks?: Array<{
          chunk_id: string;
          doc_id: string;
          filename: string;
          collection: string;
          page: number;
          version: number;
          text: string;
          wrapped_text: string;
          injection_flagged: boolean;
        }>;
      }>(
        "/v1/rag/ingest",
        {
          method: "POST",
          body: JSON.stringify({
            filename,
            pages,
            collection: body.collection || "default",
            size_bytes: sizeBytes,
          }),
        },
        6000,
      );
      if (py.ok && py.data.document) {
        const createdAt = py.data.document.created_at || new Date().toISOString();
        const mappedChunks: OcrDocumentChunk[] = (py.data.chunks || []).map((c) => ({
          id: c.chunk_id,
          docId: c.doc_id,
          filename: c.filename,
          collection: c.collection,
          page: c.page,
          version: c.version,
          sha256: py.data.document?.sha256_hash || "",
          text: c.text,
          wrappedText: c.wrapped_text,
          injectionFlagged: c.injection_flagged,
          createdAt,
        }));
        return NextResponse.json({
          engine: "python-rag-db",
          duplicateSkipped: Boolean(py.data.duplicate_skipped),
          assignedVersion: py.data.document.version ?? 1,
          newChunkCount: py.data.chunk_count ?? mappedChunks.length,
          document: py.data.document,
          chunks: [...(body.existingChunks || []), ...mappedChunks],
        });
      }

      const incoming = chunkDocumentText({
        docId: `doc-${Date.now().toString(36)}`,
        filename,
        collection: body.collection || "default",
        pages,
      });
      const result = deduplicateAndVersionChunks(body.existingChunks || [], incoming);
      return NextResponse.json({
        engine: "nextjs-standalone",
        duplicateSkipped: result.duplicateSkipped,
        assignedVersion: result.assignedVersion,
        newChunkCount: incoming.length,
        chunks: result.merged,
      });
    }

    const query = String(body.query || "").trim();
    if (!query) {
      return NextResponse.json({ error: "Search query is required." }, { status: 400 });
    }

    const pySearch = await queryPythonBackend<{
      results?: Array<{
        chunk_id: string;
        doc_id: string;
        filename: string;
        collection: string;
        page: number;
        version: number;
        score: number;
        text: string;
        wrapped_text: string;
        injection_flagged: boolean;
      }>;
    }>(
      "/v1/rag/search",
      {
        method: "POST",
        body: JSON.stringify({
          query,
          collection: body.collectionFilter || null,
          top_k: body.topK ?? 8,
        }),
      },
      5000,
    );

    const staticHits = hybridSearchCorpus({
      query,
      chunks: getStaticKnowledgeCorpus(),
      ocrChunks: body.existingChunks || [],
      collectionFilter: body.collectionFilter,
      topK: body.topK ?? 8,
    });

    if (pySearch.ok && Array.isArray(pySearch.data.results) && pySearch.data.results.length > 0) {
      return NextResponse.json({
        engine: "python-rag-db",
        results: [...pySearch.data.results, ...staticHits].slice(0, body.topK ?? 8),
      });
    }

    return NextResponse.json({ engine: "nextjs-standalone", results: staticHits });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "RAG error" },
      { status: 500 },
    );
  }
}
