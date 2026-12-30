# SARISAGPT — Open-Source Robotics AI Copilot

**SARISAGPT** is a RoboGPT-inspired autonomous robotics engineering copilot built for **Sarisa Sai Dinesh** and **[SARISA Robotics](https://sarisarobotics.pages.dev)**, architected for **AWS Amplify SSR (`Next.js 15.5.31`) + Browser WebGPU**.

## Core Capabilities

- **Max Open-Source AI Stack for AWS Amplify**:
  - **Zero-Key WebGPU Engine (`@mlc-ai/web-llm`)**: Runs quantized open-weights models directly in a WebGPU Web Worker (`Qwen3-8B`, `DeepSeek-R1-Distill-Qwen-7B`, `Llama-3.1-8B`, `Phi-3.5-mini`, `Qwen2.5-3B`, `Llama-3.2-1B`) with zero API costs and zero server RAM bottlenecks.
  - **SSR Open-Source Cloud Gateway (`/api/chat`, `/api/ocr`)**: Supports Hugging Face Inference (`HF_TOKEN`), OpenRouter (`OPENROUTER_API_KEY`), Groq (`GROQ_API_KEY`), Together AI, or self-hosted **vLLM / Ollama** (`Qwen3-235B-A22B`, `DeepSeek-V3`, `DeepSeek-R1`, `Llama-4-Maverick`, `Qwen2.5-VL-72B`) cleanly inside Amplify's 60s / 512 MB SSR compute limits.
  - **Instant Zero-Wait Robotics Tool Router**: Executes real tool calls, hybrid RAG retrieval, and structured engineering synthesis in `< 30ms` even before downloading WebGPU weights.
- **12 Real-Time Robotics & Freelance Tools**:
  - Hybrid robotics knowledge search (191+ RoboAtlas stacks + 5 SARISA UAS stacks), Dinesh project lookup (`X-Terminator`, `Elastic Copter`, `Operation Sindoor`, `Skye Air BVLOS`, `SAE AUTONOM 2021`), UAV TWR & LiPo endurance physics calculator, REP-103 NED↔ENU quaternion converter, URDF inertia tensor generator, sensor/MCAP bandwidth sizer, DDS/Zenoh QoS config builder, ROS 2 Humble/Jazzy Dockerfile/node scaffold generator, ROS compatibility checker, Freelance scoping (`PKG-01..04`), OCR RAG document search, and live 3D Telemetry Bay control.
- **Best Open-Source OCR + Hybrid RAG**:
  - Drag-and-drop **PDFs (multi-page scanned or native)** via `pdfjs-dist` + **Images/Diagrams/Error Logs** via `tesseract.js` (plus optional cloud `Qwen2.5-VL` VLM OCR).
  - Real browser-local **Transformers.js (`bge-small-en-v1.5`) dense embeddings + BM25 Reciprocal Rank Fusion** persisted in **IndexedDB** with source citations.
- **Customizable Jarvis Voice Studio**:
  - Hands-free microphone STT (`Web Speech API` + wake-word `"Jarvis"` / `"Sarisa"` + push-to-talk), **Kokoro-82M (`kokoro-js`)** Apache-2.0 neural TTS with British/American Jarvis presets (`bm_george`, `bm_daniel`, `bf_emma`, `am_adam`, `af_heart`), pitch/rate sliders, and **Web Audio API HUD DSP telemetry chimes & voice filtering**.

## Quickstart

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:43128`. See [DEPLOY.md](DEPLOY.md) for AWS Amplify Hosting and Amplify Gen 3 deployment.
