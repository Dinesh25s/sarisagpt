import { NextResponse } from "next/server";
import roboticsCatalog from "@/data/robotics-catalog.json";
import { DINESH_PROJECTS, FREELANCE_PACKAGES, SARISA_UAS_STACKS } from "@/data/dinesh-portfolio";
import { AMPLIFY_ARCHITECTURE_LIMITS } from "@/lib/models-config";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "SARISAGPT",
    runtime: "Next.js 15.5 SSR (AWS Amplify Compatible)",
    limits: AMPLIFY_ARCHITECTURE_LIMITS,
    knowledgeCounts: {
      ...roboticsCatalog.counts,
      dineshProjects: DINESH_PROJECTS.length,
      sarisaUasStacks: SARISA_UAS_STACKS.length,
      freelancePackages: FREELANCE_PACKAGES.length,
    },
    providersConfigured: {
      huggingface: Boolean(process.env.HF_TOKEN),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
      customOpenAiCompat: Boolean(process.env.OPENAI_COMPAT_BASE_URL),
    },
  });
}
