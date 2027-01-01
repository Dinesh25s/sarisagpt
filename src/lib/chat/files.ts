import type { Attachment } from "./types";
export const accepted =
  ".txt,.md,.csv,.json,.py,.js,.ts,.tsx,.jsx,.css,.html,.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp";
function xml(bytes: Uint8Array) {
  const source = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE/i.test(source)) throw Error("Unsafe XML.");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Invalid Office XML.");
  return doc;
}
const children = (doc: Element | Document, tag: string) =>
  Array.from(doc.getElementsByTagNameNS("*", tag));
async function office(bytes: Uint8Array, word: boolean) {
  const { unzipSync } = await import("fflate");
  let total = 0;
  const parts = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !(word
          ? entry.name === "word/document.xml"
          : /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(entry.name))
      )
        return false;
      total += entry.originalSize;
      if (total > 10000000 || entry.originalSize < 1)
        throw Error("Office document is too large.");
      return true;
    },
  });
  if (word)
    return children(xml(parts["word/document.xml"]), "p")
      .map((p) =>
        children(p, "t")
          .map((t) => t.textContent)
          .join(""),
      )
      .join("\n");
  const shared = parts["xl/sharedStrings.xml"]
    ? children(xml(parts["xl/sharedStrings.xml"]), "si").map(
        (e) => e.textContent,
      )
    : [];
  let text = "";
  for (const [name, data] of Object.entries(parts)) {
    if (!name.includes("worksheets")) continue;
    const rows = children(xml(data), "row");
    if (!rows.length) continue;
    text += name.split("/").pop() + "\n";
    for (const row of rows) {
      for (const cell of children(row, "c")) {
        const kind = cell.getAttribute("t");
        const value =
          children(cell, kind === "inlineStr" ? "is" : "v")[0]?.textContent ||
          "";
        text +=
          (cell.getAttribute("r") || "") +
          "=" +
          (kind === "s" ? shared[Number(value)] || "" : value) +
          "\t";
        if (text.length > 40000)
          throw Error("Spreadsheet exceeds 40,000 characters.");
      }
      text += "\n";
    }
  }
  return text;
}
async function pdf(bytes: Uint8Array) {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = lib.getDocument({ data: bytes });
  try {
    const doc = await task.promise;
    if (doc.numPages > 80) throw Error("PDF exceeds 80 pages.");
    let text = "";
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      text +=
        content.items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
      if (text.length > 40000) throw Error("PDF exceeds 40,000 characters.");
      page.cleanup();
    }
    return text;
  } finally {
    await task.destroy();
  }
}
export async function extract(file: File): Promise<Attachment> {
  const name = file.name,
    ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (!accepted.split(",").includes(ext)) throw Error("Unsupported format.");
  if (file.size > 5000000 || !file.size)
    throw Error("Choose a nonempty file under 5 MB.");
  if ([".jpg", ".jpeg", ".webp", ".png"].includes(ext)) {
    if (file.size > 2000000) throw Error("Choose an image under 2 MB.");
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error("Image unreadable."));
      reader.readAsDataURL(file);
    });
    return { name, image };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = (
    ext === ".pdf"
      ? await pdf(bytes)
      : ext === ".docx" || ext === ".xlsx"
        ? await office(bytes, ext === ".docx")
        : new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  ).trim();
  if (!text || text.includes("\u0000"))
    throw Error("No readable text found. Scanned pages need OCR.");
  if (text.length > 40000)
    throw Error("Choose an excerpt under 40,000 characters.");
  return { name, text };
}
