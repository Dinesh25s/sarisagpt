import { NextResponse } from "next/server";
import {
  AMPLIFY_ARCHITECTURE_LIMITS,
  CLOUD_OPENSOURCE_MODELS,
  WEBGPU_MODELS,
} from "@/lib/models-config";
import { CORE_ROUTING_MODES, queryPythonBackend } from "@/lib/sarisa-core";

export const dynamic = "force-dynamic";

export async function GET() {
  const py = await queryPythonBackend<{ status: string }>("/health", undefined, 1500);

  const serverProviders = {
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    huggingface: Boolean(process.env.HF_TOKEN?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    custom: Boolean(process.env.OPENAI_COMPAT_BASE_URL?.trim()),
    pythonLabWorker: py.ok,
  };

  return NextResponse.json({
    amplifyLimits: AMPLIFY_ARCHITECTURE_LIMITS,
    serverProviders,
    routingModes: CORE_ROUTING_MODES,
    cloudModels: CLOUD_OPENSOURCE_MODELS,
    webGpuModels: WEBGPU_MODELS,
    safetyDefaults: {
      requireHumanActuationApproval: process.env.REQUIRE_HUMAN_ACTUATION_APPROVAL !== "false",
      allowPhysicalHardwareControl: process.env.ALLOW_PHYSICAL_HARDWARE_CONTROL === "true",
      lowCostMode: process.env.SARISA_LOW_COST_MODE !== "false",
      dailyBudgetInr: Number(process.env.SARISA_DAILY_BUDGET_INR || 150),
      monthlyBudgetInr: Number(process.env.SARISA_MONTHLY_BUDGET_INR || 3500),
    },
  });
}
