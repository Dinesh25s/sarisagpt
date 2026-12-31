# MODEL_REGISTRY.md — Verified Model Catalog & Licensing Matrix

> Last audited: December 31, 2026. Only verified released model identifiers, exact licenses, and observed reference specs/prices are listed.

## 1. Priority Foundation Models

| Alias | Exact Verified ID | License Class | Parameters / Arch | Context Window | Capabilities | Est. Cloud Pricing (USD / 1M tok) | Sarisa Core Role |
|---|---|---|---|---|---|---|---|
| **Gemma 4 26B-A4B** | `google/gemma-4-26B-A4B-it` | **Apache 2.0** (Permissive Open-Weight) | 26B total / 4B active MoE | 262,144 | Text, Vision, Tool Calling, Low-Latency | ~$0.07 in / $0.34 out | `Fast` mode, default low-cost vision & quick tools |
| **DeepSeek V4.1 Flash** | `deepseek-ai/DeepSeek-V4.1-Flash-1214` | **MIT** (Permissive Open-Weight) | Sparse MoE + KV-cache compression | 131K–262K | Coding Agents, Tool Calling, Math/Reason | ~$0.028–$0.28 in / $1.01 out ($0.003 cached) | `Code Agent`, `Think`, `Mathematics`, cheap structured execution |
| **Qwen4 35B-A3B** | `Qwen/Qwen4-35B-A3B` | **Apache 2.0** (Permissive Open-Weight) | 35B total / 3B active MoE (+ n-gram/draft) | 1,048,576 | Text, Image, Video, Deep Research, Long RAG | ~$0.15 in / $0.60 out (tiered) | `Deep Research`, `Physics`, `Robotics Lab`, multimodal datasheets |
| **Kimi K3.1 Pro** | `moonshotai/Kimi-K3.1-Pro` | **Kimi K3.1 Pro License** (**Restricted Custom License**) | 2.8T total / 104B active MoE | 1,000,000 | Heavyweight Reasoning, Research Escalation | ~$3.00 in / $15.00 out | **Optional `Expert` escalation only** — explicitly badged Restricted & High-Cost |

## 2. Permissive Cloud Fallback & Browser WebGPU Models

| Alias | Exact ID | License | Runtime | Role |
|---|---|---|---|---|
| **DeepSeek R1** | `deepseek-ai/DeepSeek-R1` | MIT | OpenRouter / HF Router | Structured chain-of-thought verification fallback |
| **Qwen 2.5 Coder 32B** | `Qwen/Qwen2.5-Coder-32B-Instruct` | Apache 2.0 | HF / OpenRouter / vLLM | Coding fallback |
| **Llama 3.3 70B** | `meta-llama/Llama-3.3-70B-Instruct` | Llama 3.3 Community | Groq / OpenRouter | Low-latency fallback |
| **WebGPU Qwen2.5 3B** | `Qwen2.5-3B-Instruct-q4f16_1-MLC` | Apache 2.0 | Browser WebGPU (`@mlc-ai/web-llm`) | Zero-cost `Local/Private` offline execution |
| **WebGPU Qwen2.5 Coder 1.5B** | `Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC` | Apache 2.0 | Browser WebGPU | Ultra-fast local offline coding assistant |
| **WebGPU Phi-3.5 Mini** | `Phi-3.5-mini-instruct-q4f16_1-MLC` | MIT | Browser WebGPU | Zero-cost `Local/Private` general fallback |

## 3. Compliance Notes
- Models with custom/restricted terms (`Kimi K3.1 Pro`, `Llama 3.3 Community`) are explicitly marked in gateway metadata and UI selectors. They are never presented as unrestricted OSI open-source.
- Users may pin any permitted model per session or project, or enable `Local/Private` mode to disable all external API calls.
