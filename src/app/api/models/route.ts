import { NextResponse } from "next/server";
import {
  AMPLIFY_ARCHITECTURE_LIMITS,
  CLOUD_OPENSOURCE_MODELS,
  WEBGPU_MODELS,
} from "@/lib/models-config";

export const dynamic = "force-dynamic";

export async function GET() {
  const serverProviders = {
    huggingface: Boolean(process.env.HF_TOKEN?.trim()),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    custom: Boolean(process.env.OPENAI_COMPAT_BASE_URL?.trim()),
  };

  return NextResponse.json({
    amplifyLimits: AMPLIFY_ARCHITECTURE_LIMITS,
    serverProviders,
    cloudModels: CLOUD_OPENSOURCE_MODELS,
    webGpuModels: WEBGPU_MODELS,
  });
}
