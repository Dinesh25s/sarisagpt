import { accepted, type Note } from "./types";
export async function api<T>(command?: object): Promise<T> {
  const r = await fetch(
    "/api/knowledge",
    command
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        }
      : { cache: "no-store" },
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed.");
  return result;
}
export async function extractDocument(file: File) {
  if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
    const bitmap = await createImageBitmap(file);
    const pixels = bitmap.width * bitmap.height;
    bitmap.close();
    if (pixels > 16000000) throw Error("Image exceeds 16 megapixels.");
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr/tesseract-core-lstm.wasm.js",
      langPath: "/ocr",
      workerBlobURL: false,
    });
    try {
      const text = (await worker.recognize(file)).data.text.trim();
      if (!text) throw Error("No readable English text detected.");
      return text.slice(0, 500000);
    } finally {
      await worker.terminate();
    }
  }
  const data = await (await import("../chat/files")).extract(file);
  return "text" in data ? data.text : "";
}
export async function importFile(
  file: File,
  notebook: string,
  status: (s: string) => void,
) {
  if (
    !file.size ||
    file.size > 5000000 ||
    !accepted.split(",").some((e) => file.name.toLowerCase().endsWith(e))
  )
    throw Error("Choose an accepted nonempty file up to 5 MB.");
  status("Extracting " + file.name);
  let body = "",
    error = "";
  try {
    body = await extractDocument(file);
  } catch (e) {
    error = (e instanceof Error ? e.message : "Could not extract text.").slice(
      0,
      200,
    );
  }
  status("Uploading " + file.name);
  const checksum = btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      ),
    ),
  );
  const { id, url } = await api<{ id: string; url: string }>({
    action: "prepare",
    title: file.name,
    bytes: file.size,
    checksum,
  });
  try {
    const put = await fetch(url, {
      method: "PUT",
      body: file,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/octet-stream",
        "If-None-Match": "*",
        "x-amz-checksum-sha256": checksum,
      },
    });
    if (!put.ok) throw Error("Upload failed.");
    return await api<{ id: string }>({
      action: "complete",
      id,
      notebook,
      body,
      error,
    });
  } catch (e) {
    await api({ action: "cancel", id }).catch(() => {});
    throw e;
  }
}
export async function original(id: string) {
  return (await api<{ url: string }>({ action: "download", id })).url;
}
export async function exportZip(notes: Note[], status: (s: string) => void) {
  const { zipSync, strToU8 } = await import("fflate");
  const files: Record<string, Uint8Array> = {};
  const safe = (s: string) =>
    s
      .replace(/[^\p{L}\p{N} _.-]/gu, "_")
      .replace(/^\.+/, "_")
      .slice(0, 110) || "Untitled";
  for (const [i, n] of notes.entries()) {
    status("Exporting " + (i + 1) + " of " + notes.length);
    const path =
      "Notes/" +
      (n.notebook ? n.notebook.split("/").map(safe).join("/") + "/" : "") +
      safe(n.title.replace(/\.md$/i, ""));
    const { body, revision } = await api<{ body: string; revision: number }>({
      action: "read",
      id: n.id,
    });
    if (revision !== n.revision)
      throw Error("A note changed. Refresh and retry.");
    files[path + (files[path + ".md"] ? "-" + n.id : "") + ".md"] =
      strToU8(body);
    if (n.filename) {
      const r = await fetch(await original(n.id), {
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!r.ok) throw Error("Unable to export " + n.filename);
      files["Originals/" + n.id + "/" + safe(n.filename)] = new Uint8Array(
        await r.arrayBuffer(),
      );
    }
  }
  files["library.json"] = strToU8(JSON.stringify(notes, null, 2));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
      type: "application/zip",
    }),
  );
  a.download = "Sarisa-Knowledge.zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
