import { MAX_FILE, type Entry } from "./types";
export async function request<T>(
  project: string,
  command?: object,
): Promise<T> {
  const response = await fetch(
    "/api/projects" +
      (command ? "" : "?project=" + encodeURIComponent(project)),
    command
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project, ...command }),
        }
      : { cache: "no-store" },
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Request failed.");
  return result;
}
export async function upload(
  project: string,
  parent: string | null,
  file: File,
  target?: Entry,
  confirmation?: { reply: string; step: number },
) {
  if (file.size > MAX_FILE) throw Error("Choose files up to 10 MB each.");
  const checksum = btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      ),
    ),
  );
  let excerpt;
  if (/\.(pdf|docx|xlsx)$/i.test(file.name)) {
    try {
      const data = await (await import("../chat/files")).extract(file);
      if ("text" in data) excerpt = data.text;
    } catch {
      /* Originals remain downloadable without extracted text. */
    }
  }
  const { id, url } = await request<{ id: string; url: string }>(project, {
    action: "prepare",
    title: file.name,
    parent,
    bytes: file.size,
    checksum,
    target: target?.id,
    revision: target?.revision,
  });
  try {
    const result = await fetch(url, {
      method: "PUT",
      body: file,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: {
        "If-None-Match": "*",
        "x-amz-checksum-sha256": checksum,
        "Content-Type": "application/octet-stream",
      },
    });
    if (!result.ok)
      throw Error("Upload failed. Check the bucket permissions and try again.");
    await request(project, { action: "complete", id, excerpt, confirmation });
  } catch (e) {
    await request(project, { action: "cancel", id }).catch(() => {});
    throw e;
  }
}
export async function download(project: string, file: Entry) {
  const result = await request<{ url?: string; body?: string }>(project, {
    action: "download",
    id: file.id,
    revision: file.revision,
  });
  const a = document.createElement("a");
  a.href = result.url || URL.createObjectURL(new Blob([result.body ?? ""]));
  a.download = file.title;
  a.rel = "noreferrer";
  a.click();
  if (!result.url) setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
