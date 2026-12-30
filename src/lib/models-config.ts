export interface WebGpuModelOption {
  id: string;
  label: string;
  params: string;
  vramMb: number;
  tier: "Max Workstation" | "Balanced Laptop" | "Fast Edge";
  strengths: string;
}

export interface CloudOpenSourceModelOption {
  id: string;
  provider: "huggingface" | "openrouter" | "groq" | "custom";
  label: string;
  params: string;
  supportsToolCalling: boolean;
  supportsVisionOcr: boolean;
  notes: string;
}

export const WEBGPU_MODELS: WebGpuModelOption[] = [
  {
    id: "Qwen3.5-9B-q4f16_1-MLC",
    label: "Qwen 3.5 9B (Max Browser WebGPU)",
    params: "9B · 4-bit WebGPU",
    vramMb: 6433,
    tier: "Max Workstation",
    strengths: "Maximum local intelligence for robotics reasoning, codegen & RAG inside browser WebGPU (~8GB+ VRAM).",
  },
  {
    id: "Qwen3-8B-q4f16_1-MLC",
    label: "Qwen 3 8B Instruct",
    params: "8B · 4-bit WebGPU",
    vramMb: 5696,
    tier: "Max Workstation",
    strengths: "Strong structured reasoning, ROS 2 C++/Python synthesis & math.",
  },
  {
    id: "DeepSeek-R1-Distill-Qwen-7B-q4f16_1-MLC",
    label: "DeepSeek-R1 Distill Qwen 7B",
    params: "7B · 4-bit WebGPU",
    vramMb: 5107,
    tier: "Max Workstation",
    strengths: "Chain-of-thought math & state-estimation debugging.",
  },
  {
    id: "Hermes-3-Llama-3.1-8B-q4f16_1-MLC",
    label: "Hermes 3 Llama-3.1 8B (Tool Tuning)",
    params: "8B · 4-bit WebGPU",
    vramMb: 4876,
    tier: "Max Workstation",
    strengths: "Fine-tuned specifically for JSON function calling & multi-step agents.",
  },
  {
    id: "Qwen3.5-4B-q4f16_1-MLC",
    label: "Qwen 3.5 4B (Recommended Laptop)",
    params: "4B · 4-bit WebGPU",
    vramMb: 3868,
    tier: "Balanced Laptop",
    strengths: "Best speed/quality sweet spot on integrated GPUs & MacBooks.",
  },
  {
    id: "Phi-4-mini-instruct-q4f16_1-MLC",
    label: "Phi-4 Mini Instruct",
    params: "3.8B · 4-bit WebGPU",
    vramMb: 3438,
    tier: "Balanced Laptop",
    strengths: "Compact STEM reasoning & structured robotics outputs.",
  },
  {
    id: "gemma-4-E2B-it-q4f16_1-MLC",
    label: "Gemma 4 E2B Instruct",
    params: "E2B · 4-bit WebGPU",
    vramMb: 3387,
    tier: "Balanced Laptop",
    strengths: "Google open-weights edge model with crisp instruction following.",
  },
  {
    id: "Qwen3.5-2B-q4f16_1-MLC",
    label: "Qwen 3.5 2B (Fast)",
    params: "2B · 4-bit WebGPU",
    vramMb: 2245,
    tier: "Fast Edge",
    strengths: "Fast startup (~1.1GB cached) for quick robotics RAG chats.",
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    label: "Llama 3.2 1B (Ultra-Light)",
    params: "1B · 4-bit WebGPU",
    vramMb: 879,
    tier: "Fast Edge",
    strengths: "Lowest VRAM footprint (~880MB) for mobile & lightweight laptops.",
  },
  {
    id: "SmolLM2-360M-Instruct-q4f32_1-MLC",
    label: "SmolLM2 360M (Compatibility)",
    params: "360M · 4-bit WebGPU",
    vramMb: 580,
    tier: "Fast Edge",
    strengths: "Compact model for adapters without shader-f16. Use Instant RAG for verified robotics data.",
  },
];

export const CLOUD_OPENSOURCE_MODELS: CloudOpenSourceModelOption[] = [
  {
    id: "Qwen/Qwen3-235B-A22B-Instruct-2507",
    provider: "huggingface",
    label: "Qwen 3 235B-A22B (HF Router)",
    params: "235B MoE · Apache 2.0",
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Flagship open-source tool calling & robotics architecture synthesis via Amplify SSR.",
  },
  {
    id: "deepseek-ai/DeepSeek-V3-0324",
    provider: "huggingface",
    label: "DeepSeek V3 (HF Router)",
    params: "671B MoE · MIT",
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Top open-source coding, C++/ROS 2 & mathematical control reasoning.",
  },
  {
    id: "Qwen/Qwen2.5-VL-72B-Instruct",
    provider: "huggingface",
    label: "Qwen 2.5 VL 72B (Vision OCR)",
    params: "72B VLM · Apache 2.0",
    supportsToolCalling: false,
    supportsVisionOcr: true,
    notes: "Multimodal schematic, Pixhawk wiring pinout & scanned PDF OCR.",
  },
  {
    id: "qwen/qwen3-235b-a22b",
    provider: "openrouter",
    label: "Qwen 3 235B-A22B (OpenRouter)",
    params: "235B MoE · Apache 2.0",
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "High-speed serverless open-weights via OpenRouter.",
  },
  {
    id: "deepseek/deepseek-chat-v3-0324",
    provider: "openrouter",
    label: "DeepSeek V3 (OpenRouter)",
    params: "671B MoE · MIT",
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Frontier open-weights model via OpenRouter.",
  },
  {
    id: "meta-llama/llama-4-maverick-17b-128e-instruct",
    provider: "groq",
    label: "Llama 4 Maverick 17B-128E (Groq)",
    params: "400B Total MoE · Fast LPU",
    supportsToolCalling: true,
    supportsVisionOcr: true,
    notes: "Sub-second real-time voice/tool latency on Groq LPU.",
  },
  {
    id: "llama-3.3-70b-versatile",
    provider: "groq",
    label: "Llama 3.3 70B Versatile (Groq)",
    params: "70B · Open Weights",
    supportsToolCalling: true,
    supportsVisionOcr: false,
    notes: "Rock-solid real-time function calling on Groq.",
  },
];

export const AMPLIFY_ARCHITECTURE_LIMITS = {
  maxMemoryMb: 2048,
  maxTimeoutSec: 60,
  maxPackageSizeMb: 512,
  maxRequestSizeMb: 6,
  summary:
    "AWS Amplify Hosting Compute caps SSR Lambdas at 512 MB bundle, 2,048 MB RAM, and 60s timeout. SARISAGPT maximizes open-source capability by pairing tiny SSR tool/API proxies (for 70B–671B DeepSeek/Qwen3/Llama 4 cloud models) with zero-server-weight browser WebGPU LLMs (up to Qwen3.5-9B), Tesseract/PDF.js OCR, Transformers.js vector RAG, and Kokoro-82M Jarvis voice.",
};
