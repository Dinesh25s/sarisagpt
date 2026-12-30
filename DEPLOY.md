# Deploy SARISAGPT on AWS Amplify (Gen 3 & Amplify Hosting)

SARISAGPT is engineered specifically around **AWS Amplify SSR Compute limits** (max 512 MB function package, 2,048 MB RAM, 60s SSR timeout, 6 MB request size):

- **Zero Server Weight Bloat**: Heavy open-source AI runtimes (`@mlc-ai/web-llm`, `@huggingface/transformers`, `kokoro-js`, `tesseract.js`, `pdfjs-dist`) run in the user's browser over WebGPU/WASM and load weights on demand from Hugging Face / MLC CDNs, keeping the AWS Amplify SSR Lambda package tiny and fast.
- **Next.js `15.5.31` SSR**: Compatible with both classic **AWS Amplify Hosting** (`amplify.yml` -> `.next`) and **AWS Amplify Gen 3** (`amplify.jsonc` + `@aws-amplifygen3/adapter-nextjs` -> `.amplify`).

---

## Option 1: AWS Amplify Hosting (Git-Connected Console)

1. Open **AWS Amplify Hosting** in the AWS Management Console and click **Create new app**.
2. Connect GitHub repository `Dinesh25s/sarisagpt` and select branch `main`.
3. Amplify automatically detects `amplify.yml` at the repository root (Node 22 + `.next` SSR output).
4. *(Optional)* Add any open-source cloud inference keys under **App settings -> Environment variables** to unlock 70B–671B open-weights models via SSR `/api/chat` and `/api/ocr`:
   - `HF_TOKEN` (Hugging Face Inference Providers — DeepSeek-V3/R1, Qwen3-235B, Qwen2.5-VL-72B, Llama 4)
   - `OPENROUTER_API_KEY` (OpenRouter open-source frontier router)
   - `GROQ_API_KEY` (Ultra-low-latency Llama 4 / Qwen 3 / DeepSeek inference)
   - `OPENAI_COMPAT_BASE_URL` + `OPENAI_COMPAT_API_KEY` + `OPENAI_COMPAT_MODEL` (Self-hosted vLLM / Ollama / Together AI)
5. Deploy! Even with **zero environment variables**, SARISAGPT runs completely out-of-the-box with browser WebGPU LLMs, local Tesseract + PDF.js OCR, hybrid RAG, real-time robotics tool calling, and Jarvis voice synthesis.

---

## Option 2: AWS Amplify Gen 3 CLI

```bash
npm ci
npm run build
npm run amplify:package
aws amplifygen3 deploy -e production
```

Verify `/` (SARISAGPT Console), `/api/health`, `/api/models`, and `/api/chat` after deployment.
