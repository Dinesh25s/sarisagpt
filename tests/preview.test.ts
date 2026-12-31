import { it, expect } from "vitest";
import { formatBibtexEntry } from "../src/lib/research-engine";
import { tokenize, hybridSearchCorpus } from "../src/lib/hybrid-rag";
import { runEkfPrecisionLandingTs } from "../src/lib/ekf-precision-landing";
import { readFileSync } from "node:fs";
it("omits unknown year", () =>
  expect(
    formatBibtexEntry({
      externalId: "x",
      wrappedAbstract: "", injectionFlagged: false,
      title: "Motion",
      authors: [],
      year: null,
      doi: null,
      venue: "",
      source: "arxiv",
      url: "",
      abstract: "",
      citationCount: null,
      epistemicStatus: "preprint",
    }),
  ).not.toContain("year ="));
it("finds Telugu on page 28 beyond 60 unrelated chunks", () => {
  expect(tokenize("సెన్సార్")).toContain("సెన్సార్");
  const ocrChunks = Array.from({ length: 61 }, (_, i) => ({
    id: String(i),
    docId: "x",
    filename: "a.pdf",
    createdAt: "",
    page: i === 60 ? 28 : 1,
    text: i === 60 ? "సెన్సార్ కొలత" : "other material",
  }));
  expect(
    hybridSearchCorpus({ query: "సెన్సార్", chunks: [], ocrChunks })[0].page,
  ).toBe(28);
});
it("reproduces every supplied paired seed", () => {
  const rows = readFileSync("tests/paired.csv", "utf8")
    .trim()
    .split("\n")
    .slice(1);
  expect(rows).toHaveLength(30);
  for (const row of rows) {
    const [seed, ...expected] = row.split(",").map(Number);
    const r = runEkfPrecisionLandingTs({ seed });
    expect([r.ekfRmseM, r.complementaryRmseM, r.rawGpsRmseM]).toEqual(expected);
  }
});
it("keeps identical observations across schedules and repeats the control", () => {
  const a = runEkfPrecisionLandingTs({ seed: 5 }),
    b = runEkfPrecisionLandingTs({ seed: 5 }, true);
  expect(b.ekfRmseM).toEqual(a.ekfRmseM);
  expect(b.rawGpsRmseM).toEqual(a.rawGpsRmseM);
  expect(b.complementaryRmseM).not.toEqual(a.complementaryRmseM);
  expect(
    runEkfPrecisionLandingTs({ seed: 5 }, true).complementaryRmseM,
  ).toEqual(b.complementaryRmseM);
});
