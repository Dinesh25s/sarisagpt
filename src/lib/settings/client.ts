import {
  datasets,
  type Account,
  type ExportRow,
  type Preferences,
} from "./types";
import { original } from "../knowledge/client";
import { request } from "../projects/client";
export async function settings<T>(
  owner: string,
  path = "",
  body?: Preferences,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/settings" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Account": owner },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Settings unavailable.");
  return result;
}
export async function archive(
  owner: string,
  progress: (text: string) => void,
  signal: AbortSignal,
) {
  const { strToU8, zipSync } = await import("fflate");
  const data = await settings<Account>(owner, "", undefined, signal);
  let device = {};
  try {
    const item = localStorage.getItem("sarisa.voice." + owner);
    const { language, voice, rate, spoken, review } = JSON.parse(item || "{}");
    device = {
      language,
      voice,
      rate,
      spoken,
      review,
      theme: document.documentElement.dataset.theme,
      motion: document.documentElement.dataset.motion,
    };
  } catch {}
  const files: Record<string, Uint8Array> = {
    "account.json": strToU8(
      JSON.stringify(
        { ...data, device, exportedAt: new Date().toISOString() },
        null,
        2,
      ),
    ),
  };
  for (const section of datasets) {
    let after: string | null = null,
      number = 0;
    do {
      signal.throwIfAborted();
      progress("Exporting " + section + " · " + ++number);
      const page: { rows: ExportRow[]; next: string | null } = await settings(
        owner,
        "?section=" + section + (after ? "&after=" + after : ""),
        undefined,
        signal,
      );
      files[section + "/" + String(number).padStart(6, "0") + ".json"] =
        strToU8(JSON.stringify(page.rows, null, 2));
      if (section === "resources")
        for (const row of page.rows) {
          if (!row.original) continue;
          signal.throwIfAborted();
          const name = (row.filename || row.title || "file")
            .replace(/[^\p{L}\p{N} ._-]/gu, "_")
            .replace(/^\.+/, "_");
          const url = row.project
            ? (
                await request<{ url: string }>(row.project, {
                  action: "download",
                  id: row.id,
                  revision: row.revision,
                })
              ).url
            : await original(row.id);
          if (!url) throw Error("An original changed during export. Retry.");
          const file = await fetch(url, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal,
          });
          if (!file.ok)
            throw Error(
              "Could not export " + name + ". Check private storage and retry.",
            );
          files["originals/" + row.id + "/" + name] = new Uint8Array(
            await file.arrayBuffer(),
          );
        }
      after = page.next;
    } while (after);
  }
  signal.throwIfAborted();
  progress("Building ZIP…");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
      type: "application/zip",
    }),
  );
  a.download = "SarisaGPT-" + new Date().toISOString().slice(0, 10) + ".zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
