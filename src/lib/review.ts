import type { ResearchPaper } from "./research-engine";
export type Paper = {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  doi: string;
  url: string;
  origin: string;
  scope: string;
  body: string;
  metric: string;
  outcome: string;
  conditions: string;
  decision: "Review" | "Include" | "Exclude";
  reason: string;
  status: "Unchecked" | "Corrected" | "Retracted";
  locator: string;
  notes: string;
  version: string;
};
export function paper(id: string, title: string): Paper {
  return {
    id,
    title,
    authors: [],
    year: null,
    doi: "",
    url: "",
    origin: "Manual",
    scope: "Metadata",
    body: "",
    metric: "",
    outcome: "",
    conditions: "",
    decision: "Review",
    reason: "",
    status: "Unchecked",
    locator: "",
    notes: "",
    version: "",
  };
}
export function fromProvider(p: ResearchPaper): Paper {
  return {
    ...paper(crypto.randomUUID(), p.title),
    status: p.retracted ? "Retracted" : "Unchecked",
    authors: p.authors,
    year: p.year ?? null,
    doi: p.doi || "",
    url: p.url,
    origin: p.source,
    body: p.abstract || "",
    scope: p.abstract ? "Abstract" : "Metadata",
    version: p.externalId,
  };
}
export function mergePapers(old: Paper[], incoming: Paper[]) {
  const key = (p: Paper) =>
    p.doi
      ? p.doi
          .trim()
          .toLowerCase()
          .replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/, "")
      : p.origin + ":" + (p.version || p.id);
  const seen = new Set(old.map(key));
  const revised = old.map((p) =>
    incoming.some((q) => key(q) === key(p) && q.status === "Retracted")
      ? { ...p, status: "Retracted" as const }
      : p,
  );
  return revised.concat(
    incoming.filter((p) => {
      if (seen.has(key(p))) return false;
      seen.add(key(p));
      return true;
    }),
  );
}
export function fixtures(): Paper[] {
  return ["A v1", "B", "E", "A v2"].map((title, i) => ({
    ...paper("fixture-" + i, title + " · synthetic"),
    origin: "Fixture",
    version: title,
    scope: "Test excerpt",
    body: [
      "The position noise standard deviation is 40 mm. 3D trajectory RMSE 0.20 m over 30 runs.",
      "2D final position error 12 cm.",
      "3D trajectory RMSE 0.31 m over 30 runs.",
      "The position noise standard deviation is 50 mm.",
    ][i],
    locator: ["pp. 27–28", "page unknown", "test excerpt", "p. 29"][i],
    metric: [
      "3D trajectory RMSE",
      "2D endpoint error",
      "3D trajectory RMSE",
      "Position noise σ",
    ][i],
    outcome: ["0.20 m", "12 cm", "0.31 m", "50 mm"][i],
    conditions:
      i === 0 || i === 2
        ? "Synthetic dataset · same method · 30 runs"
        : "Synthetic dataset",
    decision: "Include" as const,
  }));
}
export function included(p: Paper) {
  return p.decision === "Include" && p.status !== "Retracted";
}
export function compare(a: Paper, b: Paper, lang: string) {
  const hi = lang.startsWith("hi"),
    te = lang.startsWith("te");
  const lead =
    a.title +
    " [" +
    a.locator +
    "] " +
    a.metric +
    " " +
    a.outcome +
    " · " +
    b.title +
    " [" +
    b.locator +
    "] " +
    b.metric +
    " " +
    b.outcome +
    ". ";
  if (
    !included(a) ||
    !included(b) ||
    !a.metric ||
    !a.outcome ||
    !b.outcome ||
    !b.metric
  )
    return hi
      ? "पहले दोनों परिणामों की जाँच करें।"
      : te
        ? "ముందు రెండు ఫలితాలను సమీక్షించండి."
        : "Review and include both outcomes before comparison.";
  if (a.metric !== b.metric || !a.conditions || a.conditions !== b.conditions)
    return (
      lead +
      (hi
        ? "माप या परिस्थितियाँ अलग हैं। सीधे तुलना नहीं कर सकते।"
        : te
          ? "కొలతలు లేదా పరిస్థితులు వేరు. నేరుగా పోల్చలేము."
          : "Incomparable metrics or conditions. An endpoint measures only the final position. Trajectory RMSE covers the path. No winner.")
    );
  return (
    lead +
    (hi
      ? "कारण की पुष्टि नहीं हुई है।"
      : te
        ? "కారణం నిర్ధారించబడలేదు."
        : (a.outcome === b.outcome
            ? "Same reported value."
            : "Different reported outcomes.") +
          " Matched labels require manual verification of units, frame and denominator. Cause unverified.")
  );
}
export function toMetres(value: string) {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m)$/i);
  if (!match) return null;
  const n =
    Number(match[1]) /
    ({ mm: 1000, cm: 100, m: 1 }[match[2].toLowerCase()] || 1);
  return n > 0 && n <= 1 ? n : null;
}
const line = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
export function exportReview(papers: Paper[], format: string) {
  const selected = papers.filter(included);
  if (format === "csv") {
    const fields = [
      "id",
      "title",
      "authors",
      "year",
      "doi",
      "url",
      "origin",
      "scope",
      "version",
      "locator",
      "metric",
      "outcome",
      "conditions",
      "decision",
      "reason",
      "status",
    ] as const;
    return [
      fields.join(","),
      ...papers.map((p) =>
        fields
          .map(
            (k) =>
              '"' +
              String(p[k] ?? "")
                .replace(/^([\s]*[=+@-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      ),
    ].join("\r\n");
  }
  if (format === "ris")
    return selected
      .map((p) =>
        [
          "TY  - GEN",
          "ID  - " + p.id,
          "TI  - " + line(p.title),
          ...p.authors.map((a) => "AU  - " + line(a)),
          p.year ? "PY  - " + p.year : "",
          p.doi ? "DO  - " + line(p.doi) : "",
          p.url ? "UR  - " + line(p.url) : "",
          "ER  - ",
        ]
          .filter(Boolean)
          .join("\r\n"),
      )
      .join("\r\n\r\n");
  if (format === "bib")
    return selected
      .map(
        (p) =>
          "@misc{" +
          p.id +
          ",\n" +
          Object.entries({
            title: p.title,
            author: p.authors.join(" and "),
            year: p.year,
            doi: p.doi,
            url: p.url,
          })
            .filter(([, v]) => v)
            .map(
              ([k, v]) =>
                "  " +
                k +
                " = {" +
                line(String(v))
                  .replace(/[{}\\]/g, " ")
                  .replace(/[%&#_$]/g, "\\$&") +
                "}",
            )
            .join(",\n") +
          "\n}",
      )
      .join("\n\n");
  return [
    "# Evidence review",
    papers.length +
      " records · " +
      selected.length +
      " included · " +
      papers.filter((p) => p.decision === "Exclude" || p.status === "Retracted")
        .length +
      " excluded · " +
      papers.filter((p) => p.status === "Retracted").length +
      " retracted",
    "Correction status reflects recorded checks only. Fixtures are fictional.",
    ...papers.map(
      (p) =>
        "[" +
        p.id +
        "] " +
        line(p.title) +
        " · " +
        (p.year ?? "n.d.") +
        " · " +
        p.origin +
        " · " +
        p.scope +
        " · " +
        p.status +
        " · " +
        (included(p)
          ? [p.metric, p.outcome, p.conditions, p.locator].join(" · ")
          : p.status === "Retracted"
            ? "Excluded after retraction"
            : p.decision + " " + p.reason) +
        " " +
        p.doi,
    ),
  ].join("\n\n");
}
