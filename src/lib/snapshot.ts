import { z } from "zod";
import locales from "@/data/locales.json";
const text = z.string().max(8192);
const positive = z.number().positive();
const paper = z.object({
  id: z.string().regex(/^[\w-]{1,128}$/),
  title: text,
  authors: z.array(text),
  doi: text,
  year: z.number().int().min(1).max(9999).nullable(),
  url: text,
  origin: text,
  scope: text,
  metric: text,
  outcome: text,
  conditions: text,
  decision: z.enum(["Review", "Include", "Exclude"]),
  reason: text,
  status: z.enum(["Unchecked", "Corrected", "Retracted"]),
  locator: text,
  version: text,
});
const run = z.object({
  id: z.uuid(),
  sourceLabel: text,
  approvedAt: text,
  costUsd: z.literal(0),
  engine: z.literal("landing-ts-v2"),
  matched: z.boolean(),
  evidenceId: text,
  at: text,
  config: z
    .object({
      dtS: z.literal(0.05),
      durationS: z.literal(16),
      tagNoiseStdM: positive.max(1),
      seed: z.literal(30),
    })
    .catchall(z.number()),
  rows: z
    .array(
      z.tuple([
        z.number().int(),
        z.number().nonnegative(),
        z.number().nonnegative(),
        z.number().nonnegative(),
      ]),
    )
    .length(30)
    .refine((rows) => rows.every((r, i) => r[0] === i + 1)),
});
const snapshot = z.object({
  version: z.literal(1),
  name: z.string().trim().min(1).max(70),
  papers: z.array(paper),
  runs: z.array(run),
  language: z
    .string()
    .refine((v) =>
      locales.some(([code]) => v === (code === "en" ? "en-US" : code + "-IN")),
    ),
  metres: z.boolean(),
  speed: positive.max(1.5),
  joint: z.object({ mass: positive, length: positive }),
  providers: z.array(
    z.enum(["arxiv", "openalex", "crossref", "semantic_scholar"]),
  ),
  audit: z.array(text),
});
export function normalize(content: string) {
  if (new TextEncoder().encode(content).length > 300000)
    throw Error("Snapshot exceeds 300 KB.");
  const result = snapshot.safeParse(JSON.parse(content));
  if (!result.success)
    throw Error(
      "Invalid project data. Restore requires a version 1 research backup.",
    );
  return result.data;
}
export function backup(name: string, id: string, store: Storage) {
  if (!id) throw Error("Create a saved project first.");
  const read = (key: string, fallback: unknown) =>
    JSON.parse(store.getItem("sarisa." + id + "." + key) ?? "null") ?? fallback;
  const papers = read("papers", []).map((p: Record<string, unknown>) => ({
    ...p,
    body: undefined,
    notes: undefined,
  }));
  return JSON.stringify(
    normalize(
      JSON.stringify({
        name,
        version: 1,
        papers,
        runs: read("runs", []),
        audit: read("audit", []),
        language: read("language", "en-US"),
        metres: read("metres", false),
        speed: read("speed", 1),
        joint: read("joint", { length: 0.4, mass: 2 }),
        providers: read("providers", []),
      }),
    ),
  );
}
export function restore(content: string, store: Storage) {
  const s = normalize(content);
  const id = crypto.randomUUID();
  const index = "sarisa.workspace.projects";
  const existing = JSON.parse(store.getItem(index) || "[]");
  const p = {
    id,
    name: s.name.slice(0, 54) + " · " + id.slice(0, 8),
    created: new Date().toISOString(),
  };
  const written: string[] = [];
  try {
    for (const [field, value] of Object.entries({
      ...s,
      papers: s.papers.map((p) => ({
        ...p,
        body: "",
        notes: "",
        scope: p.scope.endsWith(" · metadata only")
          ? p.scope
          : p.scope + " · metadata only",
      })),
    })) {
      if (["version", "name"].includes(field)) continue;
      const key = "sarisa." + id + "." + field;
      store.setItem(key, JSON.stringify(value));
      written.push(key);
    }
    store.setItem(index, JSON.stringify([...existing, p]));
    return p;
  } catch {
    for (const key of written) store.removeItem(key);
    throw Error("Not enough browser storage. Original project unchanged.");
  }
}
