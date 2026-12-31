import { describe, expect, it } from "vitest";
import { runTypeScriptSarisaBench } from "@/lib/sarisabench";
import { runEkfPrecisionLandingTs } from "@/lib/ekf-precision-landing";
import { routeWithSarisaCore } from "@/lib/sarisa-core";
import { CLOUD_OPENSOURCE_MODELS } from "@/lib/models-config";

describe("SarisaGPT v2.0 Core & Laboratory Verification", () => {
  it("classifies permissive open-weight models separately from restricted Kimi K3.1 Pro", () => {
    const qwen4 = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === "Qwen/Qwen4-35B-A3B");
    const kimi = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === "moonshotai/Kimi-K3.1-Pro");
    expect(qwen4?.licenseClass).toBe("permissive_open_weight");
    expect(qwen4?.licenseName).toBe("Apache 2.0");
    expect(kimi?.licenseClass).toBe("restricted_custom");
    expect(kimi?.optionalEscalationOnly).toBe(true);
  });

  it("executes all SarisaBench domain suites with 100% pass rate", () => {
    const report = runTypeScriptSarisaBench();
    expect(report.totalCases).toBeGreaterThanOrEqual(13);
    expect(report.passedCases).toBe(report.totalCases);
    expect(report.passRatePct).toBe(100);
    expect(report.byDomain.safety?.passed).toBeGreaterThanOrEqual(1);
  });

  it("verifies Flagship EKF drone precision landing RMSE outperforms raw GPS & complementary filter", () => {
    const ekf = runEkfPrecisionLandingTs({ gustMagnitudeMps2: 1.2 });
    expect(ekf.ekfRmseM).toBeLessThan(ekf.rawGpsRmseM);
    expect(ekf.ekfRmseM).toBeLessThan(ekf.complementaryRmseM);
    expect(ekf.ekfImprovementVsRawPct).toBeGreaterThan(50);
    expect(ekf.artifacts["sarisa_ekf_landing_node.py"]).toContain("PrecisionLandingEkfNode");
  });

  it("guards restricted Expert escalation in Low-Cost mode", () => {
    const d = routeWithSarisaCore({
      prompt: "Solve flight control",
      mode: "expert",
      lowCostMode: true,
      allowRestricted: false,
    });
    expect(d.primaryModel).toBe("Qwen/Qwen4-35B-A3B");
    expect(d.warnings.length).toBeGreaterThan(0);
  });

  it("plans research subqueries, detects contradictions, separates facts vs preprints, and renders markdown report", async () => {
    const {
      planResearchQueries,
      detectContradictions,
      buildEpistemicBreakdown,
      renderMarkdownReport,
      formatBibtexEntry,
    } = await import("@/lib/research-engine");
    const subq = planResearchQueries("Design Extended Kalman Filter for autonomous UAV precision landing");
    expect(subq.length).toBe(2);
    expect(subq[1]).toContain("benchmark ablation");

    const p1 = {
      externalId: "p1",
      source: "openalex" as const,
      title: "EKF Vision Landing",
      authors: ["A. Author"],
      year: 2025,
      venue: "IEEE RA-L",
      doi: "10.1109/LRA.2025.999",
      url: "https://doi.org/10.1109/LRA.2025.999",
      abstract: "Our estimator outperforms baseline under turbulent winds.",
      wrappedAbstract: "<untrusted_context>...</untrusted_context>",
      injectionFlagged: false,
      citationCount: 12,
      epistemicStatus: "peer_reviewed" as const,
      bibtex: formatBibtexEntry({
        externalId: "p1",
        source: "openalex",
        title: "EKF Vision Landing",
        authors: ["A. Author"],
        year: 2025,
        venue: "IEEE RA-L",
        doi: "10.1109/LRA.2025.999",
        url: "https://doi.org/10.1109/LRA.2025.999",
        abstract: "Our estimator outperforms baseline.",
        wrappedAbstract: "",
        injectionFlagged: false,
        citationCount: 12,
        epistemicStatus: "peer_reviewed",
      }),
    };
    const p2 = {
      ...p1,
      externalId: "p2",
      source: "arxiv" as const,
      title: "Motion Blur Degradation Study",
      venue: "arXiv Preprint",
      doi: null,
      abstract: "AprilTag tracking fails when yaw angular rate causes blur.",
      epistemicStatus: "preprint" as const,
    };

    const contradictions = detectContradictions([p1, p2]);
    expect(contradictions.length).toBe(1);
    const eb = buildEpistemicBreakdown([p1, p2], []);
    expect(eb.establishedFacts.length).toBe(1);
    expect(eb.preprintsAndHypotheses.length).toBe(1);
    const md = renderMarkdownReport({
      query: "EKF Landing",
      plannedSubqueries: subq,
      papers: [p1, p2],
      sourcesQueried: ["openalex", "arxiv"],
      extractedEquations: [],
      contradictions,
      epistemicBreakdown: eb,
      bibtexBundle: p1.bibtex,
      warnings: [],
    });
    expect(md).toContain("## Established Peer-Reviewed Evidence");
    expect(md).toContain("## Divergence & Failure Mode Signals");
  });

  it("solves real roots & computes Maclaurin series in TypeScript math fallback cleanly", async () => {
    const { runTypeScriptMathSolver } = await import("@/lib/math-physics-engine");
    const rootRes = runTypeScriptMathSolver({
      expr: "x^2 - 5*x + 6",
      operation: "solve",
      lower: 0,
      upper: 5,
    });
    expect(rootRes.verified).toBe(true);
    expect(rootRes.roots?.length).toBe(2);
    expect(rootRes.roots?.[0]).toBeCloseTo(2, 4);
    expect(rootRes.roots?.[1]).toBeCloseTo(3, 4);

    const tayRes = runTypeScriptMathSolver({
      expr: "exp(x)",
      operation: "taylor",
      xValue: 0.2,
    });
    expect(tayRes.verified).toBe(true);
    expect(tayRes.numericValue).toBeCloseTo(Math.exp(0.2), 3);
    expect(tayRes.steps.length).toBeGreaterThanOrEqual(2);
  });

  it("strips script, svg, iframe, onerror handlers, and javascript: hrefs in sanitizeHtml", async () => {
    const { sanitizeHtml } = await import("@/lib/security-guards");
    const dirty =
      '<p>Safe <strong>math</strong></p>' +
      '<img src="x" onerror=alert(1)>' +
      '<svg onload="alert(2)"><circle /></svg>' +
      '<iframe src="javascript:alert(3)"></iframe>' +
      '<a href="javascript:alert(4)">Click</a>' +
      '<a href="https://sarisarobotics.pages.dev">Docs</a>';
    const clean = sanitizeHtml(dirty);
    expect(clean).toContain("<p>Safe <strong>math</strong></p>");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<svg");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain('href="https://sarisarobotics.pages.dev"');
  });
});
