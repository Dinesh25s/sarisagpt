export type LicenseClass =
  | "permissive_open_weight"
  | "community_open_weight"
  | "restricted_custom";

export interface WebGpuModelOption {
  id: string;
  label: string;
  params: string;
  vramMb: number;
  tier: "Max Workstation" | "Balanced Laptop" | "Fast Edge";
  strengths: string;
  licenseName: string;
  licenseClass: LicenseClass;
}

export interface CloudOpenSourceModelOption {
  id: string;
  providerModelId: string;
  provider: "openrouter" | "huggingface" | "groq" | "custom";
  label: string;
  params: string;
  contextWindow: number;
  licenseName: string;
  licenseClass: LicenseClass;
  inputUsdPer1m: number;
  outputUsdPer1m: number;
  cachedInputUsdPer1m?: number;
  supportsToolCalling: boolean;
  supportsVisionOcr: boolean;
  supportsVideo?: boolean;
  optionalEscalationOnly?: boolean;
  warnings?: string[];
  notes: string;
}

export const WEBGPU_MODELS: WebGpuModelOption[] = [
  {
    id: "Qwen3.5-9B-q4f16_1-MLC",
    label: "Qwen 3.5 9B (Max Browser WebGPU)",
    params: "9B · 4-bit WebGPU",
    vramMb: 6433,
    tier: "Max Workstation",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths:
      "Maximum local intelligence for robotics reasoning, codegen & RAG inside browser WebGPU (~8GB+ VRAM).",
  },
  {
    id: "Qwen3-8B-q4f16_1-MLC",
    label: "Qwen 3 8B Instruct",
    params: "8B · 4-bit WebGPU",
    vramMb: 5696,
    tier: "Max Workstation",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths: "Strong structured reasoning, ROS 2 C++/Python synthesis & math.",
  },
  {
    id: "DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC",
    label: "DeepSeek-R1 Distill Qwen 7B",
    params: "7B · 4-bit WebGPU",
    vramMb: 5107,
    tier: "Max Workstation",
    licenseName: "MIT",
    licenseClass: "permissive_open_weight",
    strengths: "Chain-of-thought math & state-estimation debugging.",
  },
  {
    id: "Hermes-3-Llama-3.1-8B-q4f16_1-MLC",
    label: "Hermes 3 Llama-3.1 8B (Tool Tuning)",
    params: "8B · 4-bit WebGPU",
    vramMb: 4876,
    tier: "Max Workstation",
    licenseName: "Llama 3.1 Community",
    licenseClass: "community_open_weight",
    strengths: "Fine-tuned for JSON function calling & multi-step agents.",
  },
  {
    id: "Qwen3.5-4B-q4f16_1-MLC",
    label: "Qwen 3.5 4B (Recommended Laptop)",
    params: "4B · 4-bit WebGPU",
    vramMb: 3868,
    tier: "Balanced Laptop",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths: "Best speed/quality balance on integrated GPUs & laptops.",
  },
  {
    id: "Phi-4-mini-instruct-q4f16_1-MLC",
    label: "Phi-4 Mini Instruct",
    params: "3.8B · 4-bit WebGPU",
    vramMb: 3438,
    tier: "Balanced Laptop",
    licenseName: "MIT",
    licenseClass: "permissive_open_weight",
    strengths: "Compact STEM reasoning & structured robotics outputs.",
  },
  {
    id: "gemma-4-E2B-it-q4f16_1-MLC",
    label: "Gemma 4 E2B Instruct",
    params: "E2B · 4-bit WebGPU",
    vramMb: 3387,
    tier: "Balanced Laptop",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths: "Google Apache 2.0 edge model with crisp instruction following.",
  },
  {
    id: "Qwen3.5-2B-q4f16_1-MLC",
    label: "Qwen 3.5 2B (Fast)",
    params: "2B · 4-bit WebGPU",
    vramMb: 2245,
    tier: "Fast Edge",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths: "Fast startup (~1.1GB cached) for quick robotics RAG chats.",
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    label: "Llama 3.2 1B (Ultra-Light)",
    params: "1B · 4-bit WebGPU",
    vramMb: 879,
    tier: "Fast Edge",
    licenseName: "Llama 3.2 Community",
    licenseClass: "community_open_weight",
    strengths: "Lowest VRAM footprint (~880MB) for mobile & lightweight laptops.",
  },
  {
    id: "SmolLM2-360M-Instruct-q4f32_1-MLC",
    label: "SmolLM2 360M (Compatibility)",
    params: "360M · 4-bit WebGPU",
    vramMb: 580,
    tier: "Fast Edge",
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    strengths: "Compact model for adapters without shader-f16. Use Instant RAG for verified robotics data.",
  },
];

export const CLOUD_OPENSOURCE_MODELS: CloudOpenSourceModelOption[] = [
  {
    id: "google/gemma-4-26B-A4B-it",
    providerModelId: "google/gemma-4-26b-a4b-it",
    provider: "openrouter",
    label: "Gemma 4 26B-A4B Instruct (Fast Multimodal)",
    params: "26B MoE · 4B Active · Apache 2.0",
    contextWindow: 262_144,
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.0455,
    outputUsdPer1m: 0.221,
    cachedInputUsdPer1m: 0.015,
    supportsToolCalling: true,
    supportsVisionOcr: true,
    supportsVideo: true,
    notes: "Verified Dec 2026 OpenRouter catalog ($0.0455/$0.221 per 1M): multimodal text+image+video fast router model.",
  },
  {
    id: "google/gemma-4-31b-it",
    providerModelId: "google/gemma-4-31b-it",
    provider: "openrouter",
    label: "Gemma 4 31B Instruct (Apache 2.0)",
    params: "31B Dense · Apache 2.0",
    contextWindow: 262_144,
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.059,
    outputUsdPer1m: 0.098,
    supportsToolCalling: true,
    supportsVisionOcr: true,
    supportsVideo: true,
    notes: "Dense Apache 2.0 multimodal fallback ($0.059/$0.098 per 1M).",
  },
  {
    id: "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    providerModelId: "deepseek/deepseek-v4.1-flash-1214",
    provider: "openrouter",
    label: "DeepSeek V4.1 Flash 1214 (1M Code & Reasoning)",
    params: "Sparse MoE · KV Compression · MIT",
    contextWindow: 1_048_576,
    licenseName: "MIT",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.15,
    outputUsdPer1m: 0.6,
    cachedInputUsdPer1m: 0.003,
    supportsToolCalling: true,
    supportsVisionOcr: true,
    notes: "1M-context MIT coding agent, vision & structured mathematical reasoning ($0.15/$0.60 per 1M).",
  },
  {
    id: "Qwen/Qwen4-35B-A3B",
    providerModelId: "qwen/qwen4-35b-a3b",
    provider: "openrouter",
    label: "Qwen4 35B-A3B (1M Multimodal Lab Flagship)",
    params: "35B MoE · 3B Active · Apache 2.0",
    contextWindow: 1_048_576,
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.02,
    outputUsdPer1m: 0.15,
    cachedInputUsdPer1m: 0.005,
    supportsToolCalling: true,
    supportsVisionOcr: true,
    supportsVideo: true,
    notes: "Verified Dec 2026 1M-context multimodal Apache 2.0 flagship for Deep Research, Physics & Robotics Lab ($0.02/$0.15 per 1M).",
  },
  {
    id: "moonshotai/Kimi-K3.1-Pro",
    providerModelId: "moonshotai/kimi-k3.1-pro",
    provider: "openrouter",
    label: "Kimi K3.1 Pro (Restricted Custom License · Optional)",
    params: "2.8T MoE · 104B Active · Restricted",
    contextWindow: 1_048_576,
    licenseName: "Kimi K3.1 Pro License",
    licenseClass: "restricted_custom",
    inputUsdPer1m: 0.3,
    outputUsdPer1m: 8.0,
    cachedInputUsdPer1m: 0.1,
    supportsToolCalling: true,
    supportsVisionOcr: true,
    supportsVideo: true,
    optionalEscalationOnly: true,
    warnings: [
      "Restricted custom license (not unrestricted OSI open-source).",
      "Higher output cost ($0.30/M input, $8.00/M output) — blocked in Low-Cost auto routing.",
    ],
    notes: "Optional high-budget Expert escalation only when explicitly authorized.",
  },
  {
    id: "deepseek-ai/DeepSeek-R1-0528",
    providerModelId: "deepseek/deepseek-r1-0528",
    provider: "openrouter",
    label: "DeepSeek R1 0528 (MIT Reasoning Fallback)",
    params: "671B MoE · MIT",
    contextWindow: 163_840,
    licenseName: "MIT",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.5,
    outputUsdPer1m: 2.15,
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Verified MIT reasoning fallback ($0.50/$2.15 per 1M).",
  },
  {
    id: "Qwen/Qwen2.5-Coder-32B-Instruct",
    providerModelId: "qwen/qwen-2.5-coder-32b-instruct",
    provider: "openrouter",
    label: "Qwen 2.5 Coder 32B (Apache 2.0 Fallback)",
    params: "32B · Apache 2.0",
    contextWindow: 32_768,
    licenseName: "Apache 2.0",
    licenseClass: "permissive_open_weight",
    inputUsdPer1m: 0.66,
    outputUsdPer1m: 1.0,
    supportsToolCalling: false,
    supportsVisionOcr: false,
    notes: "Apache 2.0 coding fallback (OpenRouter live $0.66/$1.00 per 1M, 32K ctx).",
  },
  {
    id: "llama-3.3-70b-versatile",
    providerModelId: "llama-3.3-70b-versatile",
    provider: "groq",
    label: "Llama 3.3 70B Versatile (Groq LPU)",
    params: "70B · Llama 3.3 Community",
    contextWindow: 131_072,
    licenseName: "Llama 3.3 Community",
    licenseClass: "community_open_weight",
    inputUsdPer1m: 0.59,
    outputUsdPer1m: 0.79,
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Low-latency voice/tool execution on Groq LPU.",
  },
];

export const AMPLIFY_ARCHITECTURE_LIMITS = {
  maxMemoryMb: 2048,
  maxTimeoutSec: 60,
  maxPackageSizeMb: 512,
  maxRequestSizeMb: 6,
  summary:
    "AWS Amplify Hosting caps SSR Lambdas at 512 MB bundle, 2,048 MB RAM, and 60s timeout. SarisaGPT pairs zero-bloat Next.js SSR bridges & deterministic TypeScript solvers with optional FastAPI scientific compute (SARISA_API_URL) and zero-cost browser WebGPU execution.",
};
