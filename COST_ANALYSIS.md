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

## 2. Token Economics With Verified Models (Illustrative 10M Input / 2M Output Monthly Workload)
- **All-Kimi-K3.1-Pro (Unrouted Anti-Pattern):** ~$30 in + $30 out = **$60/mo (~₹5,100)** just on tokens (blows budget).
- **Sarisa Core Intelligent Routing (60% Gemma-4 / DeepSeek-Flash + 35% Qwen4-35B-A3B + 5% Local WebGPU + Prompt Caching):**
  - 6M cached/flash tokens on DeepSeek V4.1 Flash & Gemma 4 (~$0.05–$0.34/M) + 3.5M Qwen4-35B-A3B tokens (~$0.15–$0.60/M) + 0.5M WebGPU ($0) = **~$4–$10/month (~₹340–₹850/month)** for heavy active R&D!

## 3. Built-In Cost Protection Controls
1. **Default Budget Caps:** `SARISA_DAILY_BUDGET_INR=150`, `SARISA_MONTHLY_BUDGET_INR=3500`, `SARISA_MAX_COST_PER_REQUEST_USD=0.10`.
2. **Low-Cost Mode (`SARISA_LOW_COST_MODE=true`):** Prevents automatic escalation to restricted high-cost models (`Kimi-K3.1-Pro`) unless explicitly chosen by the user.
3. **Deterministic Offloading:** Equations, unit conversions, EKF updates, matrix operations, and BM25+Vector retrieval execute natively in Python/TS without spending LLM output tokens on arithmetic.
4. **Prompt Caching & Context Pruning:** Stable robotics system prompts & RAG headers reuse KV cache (`$0.003/1M` on DeepSeek V4.1 Flash).
