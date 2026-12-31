# MODEL_REGISTRY.md — Verified Model Catalog & Licensing Matrix

> Last verified against live `https://openrouter.ai/api/v1/models` catalog on **December 31, 2026**.
> Only verified model identifiers, exact licenses, observed context limits, modalities, and reference pricing are recorded.

## 1. Priority Foundation Models

| Alias | Exact Verified ID | OpenRouter ID | License Class | Context Window | Modalities | Live API Pricing (USD / 1M tok) | Sarisa Core Role |
|---|---|---|---|---|---|---|---|
| **Qwen4 35B-A3B** | `Qwen/Qwen4-35B-A3B` | `qwen/qwen4-35b-a3b` | **Apache 2.0** (Permissive) | 1,048,576 | Text, Image, Video | **$0.02 in / $0.15 out** | Default high-capability lab workhorse (`Deep Research`, `Deep Think`, `Physics`, `Robotics Lab`) |
| **Gemma 4 26B-A4B** | `google/gemma-4-26B-A4B-it` | `google/gemma-4-26b-a4b-it` | **Apache 2.0** (Permissive) | 262,144 | Text, Image, Video | **$0.0455 in / $0.221 out** (`:free` tier available) | `Fast` mode, multimodal diagram QA, quick low-latency routing |
| **Gemma 4 31B** | `google/gemma-4-31b-it` | `google/gemma-4-31b-it` | **Apache 2.0** (Permissive) | 262,144 | Text, Image, Video | **$0.059 in / $0.098 out** (`:free` tier available) | Low-cost multimodal reasoning fallback |
| **DeepSeek V4.1 Flash** | `deepseek-ai/DeepSeek-V4.1-Flash-1214` | `deepseek/deepseek-v4.1-flash-1214` | **MIT** (Permissive) | 1,048,576 | Text, Image | **$0.15 in / $0.60 out** (KV cache compression) | `Code Agent`, `Mathematics`, `Think`, tool-calling agent loops |
| **Kimi K3.1 Pro** | `moonshotai/Kimi-K3.1-Pro` | `moonshotai/kimi-k3.1-pro` | **Kimi K3.1 Pro License** (**Restricted Custom License**) | 1,048,576 | Text, Image, Video | **$0.30 in / $8.00 out** | **Optional `Expert` escalation only** — gated by restricted-license & max-cost checks |

## 2. Secondary Cloud & Local Browser WebGPU Models

| Alias | Exact ID | License | Context | Runtime | Pricing / Role |
|---|---|---|---|---|---|
| **DeepSeek R1 0528** | `deepseek-ai/DeepSeek-R1-0528` (`deepseek/deepseek-r1-0528`) | MIT | 163,840 | OpenRouter / HF Router | $0.50 in / $2.15 out · Heavy verification fallback |
| **Qwen 2.5 Coder 32B** | `Qwen/Qwen2.5-Coder-32B-Instruct` (`qwen/qwen-2.5-coder-32b-instruct`) | Apache 2.0 | 32,768 | OpenRouter / HF / vLLM | $0.66 in / $1.00 out (`tools=False` on OpenRouter) · Secondary coding fallback |
| **Llama 3.3 70B** | `meta-llama/Llama-3.3-70B-Instruct` (`llama-3.3-70b-versatile`) | Llama 3.3 Community | 131,072 | Groq LPU | $0.59 in / $0.79 out · Fast LPU tool calling |
| **WebGPU Qwen 3.5 4B** | `Qwen3.5-4B-q4f16_1-MLC` | Apache 2.0 | 32,768 | Browser WebGPU (`shader-f16`) | $0 · Client-private `Local/Private` desktop tier |
| **WebGPU Qwen 2.5 3B** | `Qwen2.5-3B-Instruct-q4f16_1-MLC` | Apache 2.0 | 32,768 | Browser WebGPU (`shader-f16`) | $0 · Lightweight laptop `Local/Private` |
| **WebGPU SmolLM2 360M** | `SmolLM2-360M-Instruct-q4f32_1-MLC` | Apache 2.0 | 8,192 | Browser WebGPU (`q4f32` compat) | $0 · Compatibility tier when `shader-f16` unsupported |

## 3. Compliance & Routing Policy
- Only Apache 2.0 and MIT models are marked **Permissive Open-Weight**. Custom/community terms (`Kimi K3.1 Pro License`, `Llama 3.3 Community`) are explicitly badged.
- Per-request cost ceilings (`SARISA_MAX_COST_PER_REQUEST_USD`, default `$0.10`) clamp oversized max-token settings before calling external providers.
- Provider circuit breakers open after repeated transport/5xx errors to keep latency predictable.
