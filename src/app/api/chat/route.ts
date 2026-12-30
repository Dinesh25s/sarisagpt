import { NextRequest, NextResponse } from "next/server";
import {
  executeRoboticsTool,
  SARISAGPT_TOOLS,
  selectToolsForPrompt,
  type SarisaMode,
  type ToolExecutionResult,
} from "@/lib/tools";
import { buildSystemPrompt, synthesizeZeroWaitReply } from "@/lib/response-synthesizer";
import type { OcrDocumentChunk } from "@/lib/hybrid-rag";

export const dynamic = "force-dynamic";
export const maxDuration = 55; // safely below AWS Amplify 60s SSR timeout

interface ChatRequestBody {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  mode?: SarisaMode;
  provider?: "huggingface" | "openrouter" | "groq" | "custom" | "auto";
  model?: string;
  apiKey?: string;
  customBaseUrl?: string;
  ocrChunks?: OcrDocumentChunk[];
}

function resolveProviderEndpoint(body: ChatRequestBody): {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName: string;
} | null {
  if (body.customBaseUrl) return null;
  const reqProvider = body.provider || "auto";
  const userKey = body.apiKey?.trim();

  if (reqProvider === "custom" || (reqProvider === "auto" && body.customBaseUrl?.trim())) {
    const base = (body.customBaseUrl || process.env.OPENAI_COMPAT_BASE_URL || "").trim().replace(/\/$/, "");
    const key = userKey || process.env.OPENAI_COMPAT_API_KEY?.trim() || "ollama";
    if (base) {
      return {
        baseUrl: base.endsWith("/v1") ? base : `${base}/v1`,
        apiKey: key,
        model: body.model?.trim() || process.env.OPENAI_COMPAT_MODEL || "qwen3:32b",
        providerName: "Custom OpenAI-Compat (vLLM / Ollama)",
      };
    }
  }

  if (reqProvider === "huggingface" || (reqProvider === "auto" && (userKey || process.env.HF_TOKEN))) {
    const key = userKey || process.env.HF_TOKEN?.trim() || "";
    if (key) {
      return {
        baseUrl: "https://router.huggingface.co/v1",
        apiKey: key,
        model: body.model?.trim() || "Qwen/Qwen3-235B-A22B-Instruct-2507",
        providerName: "Hugging Face Open-Source Router",
      };
    }
  }

  if (reqProvider === "openrouter" || (reqProvider === "auto" && (userKey || process.env.OPENROUTER_API_KEY))) {
    const key = userKey || process.env.OPENROUTER_API_KEY?.trim() || "";
    if (key) {
      return {
        baseUrl: "https://openrouter.ai/api/v1",
        apiKey: key,
        model: body.model?.trim() || "qwen/qwen3-235b-a22b",
        providerName: "OpenRouter Open-Weights",
      };
    }
  }

  if (reqProvider === "groq" || (reqProvider === "auto" && (userKey || process.env.GROQ_API_KEY))) {
    const key = userKey || process.env.GROQ_API_KEY?.trim() || "";
    if (key) {
      return {
        baseUrl: "https://api.groq.com/openai/v1",
        apiKey: key,
        model: body.model?.trim() || "meta-llama/llama-4-maverick-17b-128e-instruct",
        providerName: "Groq LPU Open-Weights",
      };
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatRequestBody;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content?.trim() || "";
    if (!lastUser) {
      return NextResponse.json({ error: "Empty user message." }, { status: 400 });
    }

    const mode: SarisaMode = body.mode || "all-robotics";
    const ocrChunks: OcrDocumentChunk[] = Array.isArray(body.ocrChunks) ? body.ocrChunks.slice(0, 60) : [];

    // Pre-run deterministic intent tools so model & fallback always have fresh telemetry & RAG hits
    const plannedTools = selectToolsForPrompt(lastUser, mode, ocrChunks);
    const initialResults: ToolExecutionResult[] = plannedTools.map((t) =>
      executeRoboticsTool(t.name, t.args, { ocrChunks })
    );

    const toolContextSummary = initialResults
      .map((r) => `[${r.name}]: ${r.summary}\n${JSON.stringify(r.data).slice(0, 1600)}`)
      .join("\n\n");

    const resolved = resolveProviderEndpoint(body);

    if (!resolved) {
      const synth = synthesizeZeroWaitReply({
        query: lastUser,
        mode,
        toolResults: initialResults,
      });
      return NextResponse.json({
        reply: synth.reply,
        modelUsed: "SARISAGPT Instant Tool & RAG Engine (Zero-Key Mode)",
        providerUsed: "Local Deterministic Grounding",
        toolResults: initialResults,
        citations: synth.citations,
      });
    }

    // Native multi-turn OpenAI-compatible tool-calling loop with open-source cloud LLM
    const apiMessages: Array<Record<string, unknown>> = [
      { role: "system", content: buildSystemPrompt(mode, toolContextSummary) },
      ...messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    ];

    const allToolResults: ToolExecutionResult[] = [...initialResults];
    let finalReply = "";

    for (let round = 0; round < 3; round++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 35000);

      try {
        const resp = await fetch(`${resolved.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resolved.apiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: resolved.model,
            messages: apiMessages,
            tools: SARISAGPT_TOOLS,
            tool_choice: "auto",
            temperature: 0.25,
            max_tokens: 1600,
          }),
        });

        clearTimeout(timeoutId);

        if (!resp.ok) {
          const errText = await resp.text().catch(() => "");
          throw new Error(`Provider HTTP ${resp.status}: ${errText.slice(0, 220)}`);
        }

        const json = (await resp.json()) as {
          choices?: Array<{
            message?: {
              content?: string | null;
              tool_calls?: Array<{
                id: string;
                function: { name: string; arguments: string };
              }>;
            };
          }>;
        };

        const msg = json.choices?.[0]?.message;
        if (!msg) break;

        if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
          apiMessages.push({
            role: "assistant",
            content: msg.content || "",
            tool_calls: msg.tool_calls,
          });

          for (const tc of msg.tool_calls.slice(0, 4)) {
            let parsedArgs: Record<string, unknown> = {};
            try {
              parsedArgs = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
            } catch {
              parsedArgs = {};
            }
            const res = executeRoboticsTool(tc.function.name, parsedArgs, { ocrChunks });
            allToolResults.push(res);
            apiMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({ summary: res.summary, data: res.data }).slice(0, 3500),
            });
          }
          continue;
        }

        finalReply = (msg.content || "").trim();
        break;
      } catch (err) {
        clearTimeout(timeoutId);
        // Graceful fallback to deterministic grounded reply if cloud endpoint fails/times out
        const synth = synthesizeZeroWaitReply({
          query: lastUser,
          mode,
          toolResults: allToolResults,
        });
        return NextResponse.json({
          reply: `${synth.reply}\n\n---\n*Cloud open-source fallback triggered (${err instanceof Error ? err.message : "network error"}); served from deterministic SARISA Tool & RAG Engine.*`,
          modelUsed: "SARISAGPT Tool & RAG Fallback",
          providerUsed: resolved.providerName,
          toolResults: allToolResults,
          citations: synth.citations,
        });
      }
    }

    const synth = synthesizeZeroWaitReply({ query: lastUser, mode, toolResults: allToolResults });
    return NextResponse.json({
      reply: finalReply || synth.reply,
      modelUsed: resolved.model,
      providerUsed: resolved.providerName,
      toolResults: allToolResults,
      citations: synth.citations,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid chat request" },
      { status: 500 }
    );
  }
}
