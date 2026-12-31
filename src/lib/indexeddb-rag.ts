"use client";

import type { OcrDocumentChunk } from "./hybrid-rag";

export interface StoredOcrDocument {
  docId: string;
  filename: string;
  fileType: string;
  pageCount: number;
  ocrEngine: string;
  charCount: number;
  avgConfidence: number;
  hasVectors: boolean;
  createdAt: string;
}

const DB_NAME = "sarisagpt_rag_db";
const DB_VERSION = 1;
const STORE_DOCS = "documents";
const STORE_CHUNKS = "chunks";

let embedderPromise: Promise<
  ((text: string) => Promise<number[]>) | null
> | null = null;

export function dropProject(id: string) {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME + "." + id);
    req.onsuccess = () => resolve();
    req.onerror = req.onblocked = () => reject(new Error("Database busy"));
  });
}
function openDb(id: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(id ? DB_NAME + "." + id : DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: "docId" });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const store = db.createObjectStore(STORE_CHUNKS, { keyPath: "id" });
        store.createIndex("by_docId", "docId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAllOcrRecords(id = ""): Promise<{
  documents: StoredOcrDocument[];
  chunks: OcrDocumentChunk[];
}> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return { documents: [], chunks: [] };
  }
  const db = await openDb(id);
  const tx = db.transaction([STORE_DOCS, STORE_CHUNKS], "readonly");
  const docsReq = tx.objectStore(STORE_DOCS).getAll();
  const chunksReq = tx.objectStore(STORE_CHUNKS).getAll();

  db.close();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      resolve({
        documents: (docsReq.result as StoredOcrDocument[]) || [],
        chunks: (chunksReq.result as OcrDocumentChunk[]) || [],
      });
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveOcrDocument(
  doc: StoredOcrDocument,
  chunks: OcrDocumentChunk[],
  id = "",
): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const db = await openDb(id);
  const tx = db.transaction([STORE_DOCS, STORE_CHUNKS], "readwrite");
  tx.objectStore(STORE_DOCS).put(doc);
  const chunkStore = tx.objectStore(STORE_CHUNKS);
  for (const ch of chunks) chunkStore.put(ch);

  db.close();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteOcrDocument(docId: string, id = ""): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const db = await openDb(id);
  const tx = db.transaction([STORE_DOCS, STORE_CHUNKS], "readwrite");
  tx.objectStore(STORE_DOCS).delete(docId);
  const idx = tx.objectStore(STORE_CHUNKS).index("by_docId");
  const keysReq = idx.getAllKeys(docId);
  keysReq.onsuccess = () => {
    for (const k of keysReq.result) {
      tx.objectStore(STORE_CHUNKS).delete(k);
    }
  };
  db.close();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBrowserEmbedder(
  onStatus?: (msg: string) => void,
): Promise<((text: string) => Promise<number[]>) | null> {
  if (typeof window === "undefined") return null;
  if (!embedderPromise) {
    embedderPromise = (async () => {
      try {
        onStatus?.(
          "Loading open-source vector embedding model (Xenova/bge-small-en-v1.5)...",
        );
        const transformers = await import("@huggingface/transformers");
        const extractor = await transformers.pipeline(
          "feature-extraction",
          "Xenova/bge-small-en-v1.5",
          { dtype: "q8" },
        );
        onStatus?.("Vector embedder ready (384-dim dense embeddings)");
        return async (text: string) => {
          const out = await extractor(text.slice(0, 1200), {
            pooling: "mean",
            normalize: true,
          });
          return Array.from(out.data as Float32Array);
        };
      } catch {
        return null;
      }
    })();
  }
  return embedderPromise;
}
