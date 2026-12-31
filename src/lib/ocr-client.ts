"use client";

import { chunkDocumentText, type OcrDocumentChunk } from "./hybrid-rag";
import { getBrowserEmbedder, type StoredOcrDocument } from "./indexeddb-rag";

export interface OcrProgressUpdate {
  stage: string;
  progressPct: number;
}

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "yaml",
  "yml",
  "xml",
  "urdf",
  "xacro",
  "sdf",
  "params",
  "param",
  "log",
  "csv",
  "py",
  "cpp",
  "cc",
  "hpp",
  "h",
  "c",
  "ts",
  "tsx",
  "js",
  "mjs",
  "sh",
  "dockerfile",
  "launch",
]);

function enhanceCanvasForOcr(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const boosted =
      gray > 140 ? Math.min(255, gray * 1.12) : Math.max(0, gray * 0.85);
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
  }
  ctx.putImageData(imgData, 0, 0);
}

async function runTesseractOnSource(
  languages: string,
  source: HTMLCanvasElement | Blob | string,
  onProgress?: (pct: number) => void,
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import("tesseract.js");
  const base = location.origin + "/device/ocr";
  const worker = await createWorker(languages, 1, {
    workerPath: base + "/worker.min.js",
    corePath: base,
    langPath: base,
    gzip: false,
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });
  try {
    const { data } = await worker.recognize(source);
    return {
      text: data.text || "",
      confidence: Math.round(data.confidence || 0),
    };
  } finally {
    await worker.terminate();
  }
}

export async function ingestFileWithOcr(params: {
  file: File;
  languages?: string;
  enableVectors?: boolean;
  cloudVlmConfig?: {
    enabled: boolean;
    provider?: string;
    apiKey?: string;
    model?: string;
  };
  onProgress?: (update: OcrProgressUpdate) => void;
}): Promise<{ doc: StoredOcrDocument; chunks: OcrDocumentChunk[] }> {
  const { file, enableVectors, cloudVlmConfig, onProgress } = params;
  const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const pages: Array<{ page: number; text: string; confidence?: number }> = [];
  let ocrEngine = "Direct Text Parser";

  if (ext === "pdf" || file.type === "application/pdf") {
    onProgress?.({ stage: "Loading PDF.js parser...", progressPct: 8 });
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";

    const buf = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    const totalPages = pdf.numPages;
    let usedOcr = false;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      onProgress?.({
        stage: `Inspecting PDF page ${pageNum}/${totalPages}...`,
        progressPct: 10 + Math.round((pageNum / totalPages) * 60),
      });
      try {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const extracted = textContent.items
          .map((item) => ("str" in item ? String(item.str) : ""))
          .join(" ")
          .trim();

        if (extracted.trim().length > 0) {
          pages.push({ page: pageNum, text: extracted, confidence: 99 });
        } else {
          usedOcr = true;
          onProgress?.({
            stage: `Scanned PDF page ${pageNum}/${totalPages} — running Tesseract OCR...`,
            progressPct: 15 + Math.round((pageNum / totalPages) * 60),
          });
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            enhanceCanvasForOcr(canvas);
            const res = await runTesseractOnSource(
              params.languages ?? "eng",
              canvas,
            );
            pages.push({
              page: pageNum,
              text: res.text,
              confidence: res.confidence,
            });
          }
        }
        if (pages.at(-1)?.page !== pageNum)
          pages.push({ page: pageNum, text: "", confidence: 0 });
      } catch {
        pages.push({ page: pageNum, text: "", confidence: 0 });
      }
    }
    ocrEngine = usedOcr ? "PDF.js + Tesseract.js OCR" : "PDF.js Native Text";
  } else if (
    file.type.startsWith("image/") ||
    /^(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(ext)
  ) {
    onProgress?.({ stage: "Preprocessing image for OCR...", progressPct: 15 });
    const imgUrl = URL.createObjectURL(file);
    let dataUrlForCloud = "";
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = imgUrl;
      });
      const canvas = document.createElement("canvas");
      const scale = Math.min(
        2,
        Math.max(1, 1600 / Math.max(img.width, img.height)),
      );
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrlForCloud = canvas.toDataURL("image/jpeg", 0.88);
        enhanceCanvasForOcr(canvas);
      }

      if (cloudVlmConfig?.enabled) {
        onProgress?.({
          stage: "Running Cloud Open-Source Vision OCR (Qwen-VL)...",
          progressPct: 45,
        });
        const resp = await fetch("/api/ocr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageDataUrl: dataUrlForCloud,
            filename: file.name,
            provider: cloudVlmConfig.provider,
            apiKey: cloudVlmConfig.apiKey,
            model: cloudVlmConfig.model,
          }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as { text?: string; model?: string };
          if (json.text?.trim()) {
            pages.push({ page: 1, text: json.text.trim(), confidence: 96 });
            ocrEngine = `Vision OCR (${json.model || "Qwen-VL"})`;
          }
        }
      }

      if (pages.length === 0) {
        onProgress?.({
          stage: "Running Tesseract.js local OCR...",
          progressPct: 35,
        });
        const res = await runTesseractOnSource(
          params.languages ?? "eng",
          canvas,
          (pct) => {
            onProgress?.({
              stage: `Tesseract OCR: ${pct}%`,
              progressPct: 35 + Math.round(pct * 0.45),
            });
          },
        );
        pages.push({ page: 1, text: res.text, confidence: res.confidence });
        ocrEngine = "Tesseract.js (Local Private OCR)";
      }
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  } else if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith("text/")) {
    onProgress?.({ stage: "Indexing engineering file...", progressPct: 40 });
    const rawText = await file.text();
    pages.push({ page: 1, text: rawText, confidence: 100 });
    ocrEngine = "Code / Robotics Config Parser";
  } else {
    throw new Error(
      `Unsupported file format (${file.name}). Upload PDF, PNG/JPG/WEBP image, URDF, YAML, .params, log, or code.`,
    );
  }

  onProgress?.({
    stage: "Chunking document for Hybrid RAG...",
    progressPct: 82,
  });
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const chunks = chunkDocumentText({ docId, filename: file.name, pages }).map(
    (c) => ({ ...c, sha256 }),
  );
  const missing = pages.filter((p) => !p.text.trim()).map((p) => p.page);
  if (missing.length) ocrEngine += " · No text on pages " + missing.join(", ");

  let hasVectors = false;
  if (enableVectors && chunks.length > 0) {
    onProgress?.({
      stage: "Computing dense BGE embeddings in browser...",
      progressPct: 88,
    });
    const embedder = await getBrowserEmbedder();
    if (embedder) {
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].embedding = await embedder(chunks[i].text);
      }
      hasVectors = true;
    }
  }

  const totalChars = pages.reduce((acc, p) => acc + p.text.trim().length, 0);
  const avgConfidence = pages.length
    ? Math.round(
        pages.reduce((acc, p) => acc + (p.confidence ?? 90), 0) / pages.length,
      )
    : 0;

  const doc: StoredOcrDocument = {
    docId,
    filename: file.name,
    fileType: ext.toUpperCase() || "DOC",
    pageCount: pages.length,
    ocrEngine,
    charCount: totalChars,
    avgConfidence,
    hasVectors,
    createdAt: new Date().toISOString(),
  };

  onProgress?.({
    stage: "Persisting RAG index in IndexedDB...",
    progressPct: 96,
  });
  if (!chunks.length)
    throw Error(
      "No searchable text was extracted. Check the source or OCR language.",
    );
  onProgress?.({ stage: "Indexed & ready for RAG queries", progressPct: 100 });

  return { doc, chunks };
}
