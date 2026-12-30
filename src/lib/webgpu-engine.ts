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
}

export async function detectWebGpuSupport(): Promise<WebGpuSupportInfo> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) {
    return { supported: false, adapterName: "WebGPU unavailable in this browser" };
  }
  try {
    const gpu = navigator.gpu as { requestAdapter: () => Promise<{ info?: { device?: string; architecture?: string } } | null> };
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      return { supported: false, adapterName: "No WebGPU GPU adapter exposed" };
    }
    const name = adapter.info?.device || adapter.info?.architecture || "WebGPU Hardware Adapter Ready";
    return { supported: true, adapterName: name };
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
  const webllm = await import("@mlc-ai/web-llm");
  if (cachedEngine) {
    try {
      await cachedEngine.unload();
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

export async function generateWithWebGpuEngine(params: {
  modelId: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  mode: SarisaMode;
  preToolResults: ToolExecutionResult[];
  ocrChunks: OcrDocumentChunk[];
  onLoadProgress: (text: string, pct: number) => void;
  onToken: (partial: string) => void;
}): Promise<{ reply: string; toolResults: ToolExecutionResult[] }> {
  const engine = await ensureWebGpuEngine(params.modelId, params.onLoadProgress);
  const allTools = [...params.preToolResults];
  const toolSummary = allTools
    .map((r) => `[${r.name}]: ${r.summary}\n${JSON.stringify(r.data).slice(0, 1100)}`)
    .join("\n\n");

  const systemPrompt =
    buildSystemPrompt(params.mode, toolSummary) +
    `\n\nIf you need an additional robotics calculation or search, emit a single line {"tool_call":{"name":"tool_name","args":{...}}} and stop; otherwise write the complete engineering response directly.`;

  const chatMessages = [
    { role: "system" as const, content: systemPrompt },
    ...params.messages.slice(-6),
  ];

  let fullText = "";
  const chunks = await engine.chat.completions.create({
    messages: chatMessages,
    temperature: 0.25,
    max_tokens: 1200,
    stream: true,
  });

  for await (const chunk of chunks) {
    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      fullText += delta;
      params.onToken(fullText);
    }
  }

  // Optional secondary ReAct tool hop if the local WebGPU model requested an extra tool call
  const toolMatch = fullText.match(/\{"tool_call"\s*:\s*\{"name"\s*:\s*"([^"]+)"\s*,\s*"args"\s*:\s*(\{[\s\S]*?\})\}\}/);
  if (toolMatch) {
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
