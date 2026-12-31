import { NextRequest, NextResponse } from "next/server";
import {
  chunkDocumentText,
  deduplicateAndVersionChunks,
  hybridSearchCorpus,
  type OcrDocumentChunk,
} from "@/lib/hybrid-rag";
import { getStaticKnowledgeCorpus } from "@/lib/knowledge-base";
import { validateUploadMetadata } from "@/lib/security-guards";

export const dynamic = "force-dynamic";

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

      const incoming = chunkDocumentText({
        docId: `doc-${Date.now().toString(36)}`,
        filename,
        collection: body.collection || "default",
        pages,
      });
      const result = deduplicateAndVersionChunks(body.existingChunks || [], incoming);
      return NextResponse.json({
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
    const results = hybridSearchCorpus({
      query,
      chunks: getStaticKnowledgeCorpus(),
      ocrChunks: body.existingChunks || [],
      collectionFilter: body.collectionFilter,
      topK: body.topK ?? 8,
    });
    return NextResponse.json({ results });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "RAG error" },
      { status: 500 },
    );
  }
}
