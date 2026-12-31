# Architecture Decision Record 002: Open-Weight Model Verification, Licensing Classification & Intelligent Routing

## Status
Accepted (December 31, 2026)

## Context
SarisaGPT relies on open-weight foundation models across inference APIs (OpenRouter, Hugging Face Router, Groq, vLLM/Ollama/SGLang) and local browser WebGPU runtimes, within a target monthly operating budget of INR 2,000–5,000.

Four primary candidate models were evaluated in December 2026:
1. `Qwen/Qwen4-35B-A3B`
2. `deepseek-ai/DeepSeek-V4.1-Flash-1214`
3. `moonshotai/Kimi-K3.1-Pro`
4. `google/gemma-4-26B-A4B-it`

## Verified Candidate Findings (December 31, 2026)
| Candidate | Verified License | Key Technical Characteristics | Primary Role in Sarisa Core |
|---|---|---|---|
| `Qwen/Qwen4-35B-A3B` | **Apache 2.0** (Permissive Open-Weight) | 35B total / 3B active MoE + n-gram/draft acceleration; up to 1M context; text/image/video multimodal | General research synthesis, multimodal datasheet/diagram reasoning, long-context RAG |
| `deepseek-ai/DeepSeek-V4.1-Flash-1214` | **MIT** (Permissive Open-Weight) | KV-cache compression; high coding-agent & tool-calling efficiency (~$0.028–$1.01/1M tokens) | Primary coding agent, structured reasoning, fast cheap verification turns |
| `google/gemma-4-26B-A4B-it` | **Apache 2.0** (Permissive Open-Weight) | 26B total / 4B active MoE multimodal; 262K context; low inference cost (~$0.07/M in, $0.34/M out) | Fast mode, interactive multimodal UI tasks, self-hostable quantized edge/VPS model |
| `moonshotai/Kimi-K3.1-Pro` | **Kimi K3.1 Pro License** (Restricted Custom License) | 2.8T total / 104B active MoE; 1M context; premium API cost (~$3/M in, $15/M out) | **Optional** high-budget deep-research escalation only (explicitly gated by restricted-license & cost warnings) |

## Decision
1. **Strict Licensing Honesty:** Only models under permissive OSI-aligned licenses (Apache 2.0, MIT) are classified as `Permissive Open-Weight`. `moonshotai/Kimi-K3.1-Pro` is classified explicitly as `Restricted Custom License` in `MODEL_REGISTRY.md`, backend registries, and UI badges.
2. **Sarisa Core 11-Mode Routing:** Requests route through 11 explicit modes (`Auto`, `Fast`, `Think`, `Deep Think`, `Deep Research`, `Code Agent`, `Mathematics`, `Physics`, `Robotics Lab`, `Expert`, `Local/Private`). `Auto` selects the lowest-cost model capable of the task (starting with `Gemma 4 26B-A4B` / `DeepSeek V4.1 Flash 1214` / local WebGPU) and escalates only when needed or when budget permits.
3. **Never Claim Unverified Accuracy:** Model quality claims live strictly in `SarisaBench` (`EVALUATION.md`), populated only from actual executed benchmark runs rather than promotional numbers.
