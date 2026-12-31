from __future__ import annotations

import hashlib
import math
import re
from datetime import UTC, datetime
from uuid import uuid4

from pydantic import BaseModel, Field

from sarisa.security.guards import sanitize_untrusted_text

STOP_WORDS = {
    "the", "a", "an", "and", "or", "for", "with", "in", "on", "to", "of", "is",
    "are", "how", "what", "why", "can", "it", "this", "that", "from", "by",
}


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def tokenize(text: str) -> list[str]:
    return [
        t
        for t in re.sub(r"[^a-z0-9_+.-]+", " ", text.lower()).split()
        if len(t) >= 2 and t not in STOP_WORDS
    ]


class DocumentRecord(BaseModel):
    doc_id: str = Field(default_factory=lambda: str(uuid4()))
    filename: str
    collection: str = "default"
    sha256_hash: str
    version: int = 1
    chunk_count: int = 0
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class DocumentChunk(BaseModel):
    chunk_id: str
    doc_id: str
    filename: str
    collection: str = "default"
    page: int = 1
    version: int = 1
    text: str
    wrapped_text: str
    injection_flagged: bool = False


class SearchHit(BaseModel):
    chunk_id: str
    doc_id: str
    filename: str
    collection: str
    page: int
    version: int
    score: float
    text: str
    wrapped_text: str
    injection_flagged: bool


class KnowledgeIndex:
    """Collection-scoped, SHA-256 deduplicated, versioned BM25 + lexical reranked RAG store."""

    def __init__(self) -> None:
        self.documents: dict[str, DocumentRecord] = {}
        self.chunks: list[DocumentChunk] = []

    def ingest_pages(
        self,
        filename: str,
        pages: list[tuple[int, str]],
        collection: str = "default",
        chunk_size: int = 850,
        overlap: int = 150,
    ) -> tuple[DocumentRecord, bool]:
        full_text = "\n".join(txt for _, txt in pages)
        digest = sha256_text(full_text)

        # Deduplicate identical hash within same collection & filename
        for existing in self.documents.values():
            if existing.collection == collection and existing.filename == filename and existing.sha256_hash == digest:
                return existing, True

        # Determine next version if filename already exists in collection with different content
        prior_versions = [
            d.version
            for d in self.documents.values()
            if d.collection == collection and d.filename == filename
        ]
        version = max(prior_versions, default=0) + 1
        doc_rec = DocumentRecord(
            filename=filename,
            collection=collection,
            sha256_hash=digest,
            version=version,
        )

        new_chunks: list[DocumentChunk] = []
        for page_num, raw in pages:
            clean = re.sub(r"\s+", " ", raw).strip()
            if not clean:
                continue
            start = 0
            idx = 0
            while start < len(clean):
                end = min(len(clean), start + chunk_size)
                part = clean[start:end].strip()
                if len(part) >= 10:
                    san = sanitize_untrusted_text(part, source_label=f"{filename}#p{page_num}")
                    new_chunks.append(
                        DocumentChunk(
                            chunk_id=f"{doc_rec.doc_id}-p{page_num}-c{idx}",
                            doc_id=doc_rec.doc_id,
                            filename=filename,
                            collection=collection,
                            page=page_num,
                            version=version,
                            text=part,
                            wrapped_text=san.wrapped_text,
                            injection_flagged=san.injection_detected,
                        )
                    )
                    idx += 1
                if end >= len(clean):
                    break
                start = max(start + 1, end - overlap)

        doc_rec.chunk_count = len(new_chunks)
        self.documents[doc_rec.doc_id] = doc_rec
        self.chunks.extend(new_chunks)
        return doc_rec, False

    def delete_document(self, doc_id: str) -> bool:
        if doc_id not in self.documents:
            return False
        del self.documents[doc_id]
        self.chunks = [c for c in self.chunks if c.doc_id != doc_id]
        return True

    def search(
        self,
        query: str,
        collection: str | None = None,
        top_k: int = 5,
        latest_only: bool = True,
    ) -> list[SearchHit]:
        pool = [c for c in self.chunks if collection is None or c.collection == collection]
        if latest_only and pool:
            max_ver: dict[tuple[str, str], int] = {}
            for c in pool:
                key = (c.collection, c.filename)
                max_ver[key] = max(max_ver.get(key, 0), c.version)
            pool = [c for c in pool if c.version == max_ver[(c.collection, c.filename)]]
        if not pool:
            return []
        q_tokens = tokenize(query)
        if not q_tokens:
            return []

        tokenized = [tokenize(f"{c.filename} {c.text}") for c in pool]
        n_docs = len(pool)
        avg_len = sum(len(t) for t in tokenized) / max(1, n_docs)

        df: dict[str, int] = {}
        for qt in set(q_tokens):
            df[qt] = sum(1 for dt in tokenized if qt in dt)

        scored: list[tuple[DocumentChunk, float]] = []
        k1, b = 1.5, 0.75
        q_lower = query.lower()

        for chunk, dt in zip(pool, tokenized, strict=True):
            tf: dict[str, int] = {}
            for tok in dt:
                tf[tok] = tf.get(tok, 0) + 1
            bm25 = 0.0
            for qt in q_tokens:
                freq = tf.get(qt, 0)
                if freq == 0:
                    continue
                idf = math.log((n_docs - df[qt] + 0.5) / (df[qt] + 0.5) + 1.0)
                bm25 += idf * ((freq * (k1 + 1.0)) / (freq + k1 * (1.0 - b + b * len(dt) / max(1.0, avg_len))))

            # Reranker boost for phrase proximity & version recency
            if len(q_lower) > 3 and q_lower in chunk.text.lower():
                bm25 += 2.5
            bm25 += chunk.version * 0.05
            if bm25 > 0:
                scored.append((chunk, round(bm25, 4)))

        scored.sort(key=lambda x: x[1], reverse=True)
        return [
            SearchHit(
                chunk_id=c.chunk_id,
                doc_id=c.doc_id,
                filename=c.filename,
                collection=c.collection,
                page=c.page,
                version=c.version,
                score=sc,
                text=c.text,
                wrapped_text=c.wrapped_text,
                injection_flagged=c.injection_flagged,
            )
            for c, sc in scored[:top_k]
        ]

    def export_collection(self, collection: str | None = None) -> dict[str, object]:
        docs = [d.model_dump(mode="json") for d in self.documents.values() if collection is None or d.collection == collection]
        chunks = [c.model_dump(mode="json") for c in self.chunks if collection is None or c.collection == collection]
        return {"collection": collection or "all", "documents": docs, "chunks": chunks}
