# COST_ANALYSIS.md — Budget Engineering (INR 2,000–5,000 / Month Target)

## Design Target
Keep SarisaGPT affordable for an independent robotics founder/researcher in India within **₹2,000–₹5,000/month (~$24–$60 USD/month)** while retaining frontier-grade coding, deep research, and deterministic scientific computation.

> Reference FX assumption for internal budgeting display: `1 USD = ₹85.00` (configurable via `SARISA_USD_INR_RATE`).

## 1. Monthly Infrastructure & API Cost Breakdown

| Component | Low-Cost Tier (₹2,000/mo) | Balanced Lab Tier (₹3,800/mo) | Notes |
|---|---|---|---|
| **Frontend Hosting (AWS Amplify SSR)** | ₹0 – ₹425 ($0–$5) | ₹425 ($5) | Free tier covers initial traffic; pay-as-you-go SSR beyond free credits |
| **Python API + Postgres/pgvector + Redis VPS** | ₹500 ($6 — e.g., Oracle Always Free ARM or Hetzner CX22 / Lightsail 2GB) | ₹1,275 ($15 — 4GB/8GB RAM VPS) | Runs SymPy, NumPy, SciPy, FastAPI, pgvector, EKF workers |
| **Object Storage / Backups** | ₹0 – ₹85 | ₹170 ($2) | Compressed logs, URDFs, benchmark artifacts |
| **LLM Inference Budget (Open-Weight APIs)** | ₹1,200 ($14) | ₹1,930 ($22.70) | Primarily `DeepSeek-V4.1-Flash-1214`, `Gemma-4-26B-A4B`, `Qwen4-35B-A3B` |
| **Browser WebGPU Local Compute** | ₹0 | ₹0 | Offloads drafts, embeddings (`all-MiniLM-L6-v2`), OCR (`Tesseract.js`), TTS (`Kokoro-82M`) |
| **Total Estimated Monthly Cost** | **~₹1,700 – ₹2,210/mo** | **~₹3,800/mo** | Safely inside ₹2,000–₹5,000 target |

## 2. Modeled Token Economics (Verified Dec 31, 2026 OpenRouter Prices)
> Disclaimer: Below figures are modeled traffic estimates (`1 USD = ₹85.00`); actual spend depends on prompt/cache workload and provider availability, tracked per request in [`UsageLedger`](sarisa/observability/ledger.py) with `SARISA_MAX_COST_PER_REQUEST_USD` caps.

| Model | License | Input / 1M | Output / 1M | Modeled 10M In + 2M Out Uncached Monthly Est. |
|---|---|---|---|---|
| `qwen/qwen4-35b-a3b` | Apache 2.0 | `$0.02` | `$0.15` | `$0.50` (**~₹42.50**) |
| `google/gemma-4-26b-a4b-it` | Apache 2.0 | `$0.0455` | `$0.221` | `$0.897` (**~₹76.25**) |
| `deepseek/deepseek-v4.1-flash-1214` | MIT | `$0.15` | `$0.60` | `$2.70` (**~₹229.50**) |
| `moonshotai/kimi-k3.1-pro` (Restricted) | Custom License | `$0.30` | `$8.00` | `$19.00` (~₹1,615 — blocked in low-cost auto mode) |
| Mixed Zero-Idle Routing (60% Qwen4/Gemma + 35% DeepSeek Flash + 5% Local WebGPU) | Mixed Permissive | — | — | **~$1.40 / month (~₹119/month) API tokens** |

## 3. Built-In Cost Protection Controls
1. **Default Budget Caps:** `SARISA_DAILY_BUDGET_INR=150`, `SARISA_MONTHLY_BUDGET_INR=3500`, `SARISA_MAX_COST_PER_REQUEST_USD=0.10`.
2. **Low-Cost Mode (`SARISA_LOW_COST_MODE=true`):** Prevents automatic escalation to restricted high-cost models (`Kimi-K3.1-Pro`) unless explicitly enabled (`allowRestricted=true`).
3. **Deterministic Offloading:** Equations, unit conversions, EKF updates, matrix operations, and BM25+Vector retrieval execute natively in Python/TS without spending LLM tokens on arithmetic.
4. **Zero-Idle-GPU Architecture:** Uses serverless SSR + lightweight CPU backend + client WebGPU (`Qwen3.5-4B`, `SmolLM2-360M`), incurring ₹0 GPU idle charges.
