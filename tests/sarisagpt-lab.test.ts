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
    expect(report.totalCases).toBeGreaterThanOrEqual(8);
    expect(report.passedCases).toBe(report.totalCases);
    expect(report.passRatePct).toBe(100);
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
});
