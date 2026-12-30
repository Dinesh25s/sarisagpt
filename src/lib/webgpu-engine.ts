"use client";

import type { MLCEngineInterface } from "@mlc-ai/web-llm";
import { buildSystemPrompt } from "./response-synthesizer";
import { executeRoboticsTool, type SarisaMode, type ToolExecutionResult } from "./tools";
import type { OcrDocumentChunk } from "./hybrid-rag";

let cachedEngine: MLCEngineInterface | null = null;
let loadedModelId: string | null = null;

export interface WebGpuSupportInfo {
  supported: boolean;
  adapterName: string;
  supportsF16?: boolean;
}

export async function detectWebGpuSupport(): Promise<WebGpuSupportInfo> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return { supported: false, adapterName: "WebGPU unavailable in this browser" };
  }
  try {
    const gpu = navigator.gpu as { requestAdapter: () => Promise<{ features?: {has: (feature: string) => boolean}; info?: { device?: string; architecture?: string } } | null> };
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return { supported: false, adapterName: "No WebGPU GPU adapter exposed" };
    }
    const name = adapter.info?.device || adapter.info?.architecture || "WebGPU Hardware Adapter Ready";
    return { supported: true, adapterName: name, supportsF16: adapter.features?.has("shader-f16") ?? false };
  } catch {
    return { supported: false, adapterName: "WebGPU probe blocked" };
  }
}

export async function ensureWebGpuEngine(
  modelId: string,
  onProgress: (text: string, pct: number) => void
): Promise<MLCEngineInterface> {
  if (cachedEngine && loadedModelId === modelId) {
    return cachedEngine;
  }
  if (modelId.includes("q4f16") && !(await detectWebGpuSupport()).supportsF16) {
    throw new Error("This GPU lacks shader-f16. Select the compatibility model.");
  }
  const webllm = await import("@mlc-ai/web-llm");
  if (cachedEngine) {
    const old = cachedEngine;
    cachedEngine = null;
    loadedModelId = null;
    try {
      await old.unload();
    } catch {
      /* noop */
    }
  }
  cachedEngine = await webllm.CreateMLCEngine(modelId, {
    initProgressCallback: (report) => {
      onProgress(report.text || `Loading ${modelId}...`, Math.round((report.progress || 0) * 100));
    },
  });
  loadedModelId = modelId;
  return cachedEngine;
}

type GenerationRequest = {
  modelId: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  mode: SarisaMode;
  preToolResults: ToolExecutionResult[];
  ocrChunks: OcrDocumentChunk[];
  onLoadProgress: (text: string, pct: number) => void;
  onToken: (partial: string) => void;
};

export async function generateWithWebGpuEngine(params: GenerationRequest) {
  const engine = await ensureWebGpuEngine(params.modelId, params.onLoadProgress);
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Only time inference. Weight downloads can take longer on slow connections.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error("WebGPU generation timed out"));
      void Promise.resolve().then(() => engine.interruptGenerate()).catch(() => {});
    }, 30000);
  });
  try {
    const output = await Promise.race([deadline, streamResponse(engine, {
      ...params,
      onToken: text => { if (!expired) params.onToken(text); },
    }, () => expired)]);
    if (!output.reply) throw new Error("WebGPU returned no text");
    return output;
  } finally {
    clearTimeout(timer);
  }
}

async function streamResponse(engine: MLCEngineInterface, params: GenerationRequest, expired: () => boolean) {
  const allTools = [...params.preToolResults];
  const toolSummary = allTools
    .map((r) => `[${r.name}]: ${r.summary}\n${JSON.stringify(r.data).slice(0, 1100)}`)
    .join("\n\n");

  const compact = params.modelId.startsWith("SmolLM2-");
  const systemPrompt = compact
    ? "Answer briefly. Do not invent facts. " + allTools.map(t => t.summary).join(" ").slice(0, 240)
    : buildSystemPrompt(params.mode, toolSummary) +
    `\n\nIf you need an additional robotics calculation or search, emit a single line {"tool_call":{"name":"tool_name","args":{...}}} and stop; otherwise write the complete engineering response directly.`;

  const chatMessages = [
    { role: "system" as const, content: systemPrompt },
    ...params.messages.slice(compact ? -3 : -6),
  ];

  let fullText = "";
  const chunks = await engine.chat.completions.create({
    messages: chatMessages,
    temperature: 0.25,
    max_tokens: compact ? 192 : 1200,
    stream: true,
  });

  for await (const chunk of chunks) {
    if (expired()) break;
    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      fullText += delta;
      params.onToken(fullText);
    }
  }

  // Optional secondary ReAct tool hop if the local WebGPU model requested an extra tool call
  const toolMatch = fullText.match(/\{"tool_call"\s*:\s*\{"name"\s*:\s*"([^"]+)"\s*,\s*"args"\s*:\s*(\{[\s\S]*?\})\}\}/);
  if (toolMatch && !expired()) {
    try {
      const toolName = toolMatch[1];
      const toolArgs = JSON.parse(toolMatch[2]) as Record<string, unknown>;
      const extraRes = executeRoboticsTool(toolName, toolArgs, { ocrChunks: params.ocrChunks });
      allTools.push(extraRes);

      let followup = "";
      const chunks2 = await engine.chat.completions.create({
        messages: [
          ...chatMessages,
          { role: "assistant" as const, content: fullText },
          {
            role: "user" as const,
            content: `Tool "${toolName}" returned: ${JSON.stringify(extraRes.data).slice(0, 1800)}. Now give the final concise engineering answer without emitting another tool_call JSON.`,
          },
        ],
        temperature: 0.2,
        max_tokens: 1000,
        stream: true,
      });
      for await (const c2 of chunks2) {
        if (expired()) break;
        const d2 = c2.choices[0]?.delta?.content || "";
        if (d2) {
          followup += d2;
          params.onToken(followup);
        }
      }
      if (followup.trim()) fullText = followup;
    } catch {
      /* keep original output */
    }
  }

  return { reply: fullText.trim(), toolResults: allTools };
}
