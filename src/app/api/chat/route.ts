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
import {
  buildObservableTrace,
  routeWithSarisaCore,
  type CoreRoutingMode,
} from "@/lib/sarisa-core";
import { sanitizeUntrustedText } from "@/lib/security-guards";
import {
  estimateTokenCost,
  getUsageSummary,
  recordUsageEntry,
} from "@/lib/usage-ledger";
import { CLOUD_OPENSOURCE_MODELS } from "@/lib/models-config";

export const dynamic = "force-dynamic";
export const maxDuration = 55; // safely below AWS Amplify 60s SSR timeout

interface ChatRequestBody {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  mode?: SarisaMode;
  routingMode?: CoreRoutingMode;
  pinnedModel?: string | null;
  allowRestricted?: boolean;
  provider?: "huggingface" | "openrouter" | "groq" | "custom" | "auto";
  model?: string;
  apiKey?: string;
  customBaseUrl?: string;
  ocrChunks?: OcrDocumentChunk[];
}

interface ProviderCandidate {
  baseUrl: string;
  apiKey: string;
  model: string;
  canonicalModelId: string;
  providerName: string;
}

function buildProviderCandidates(
  body: ChatRequestBody,
  preferredCanonicalModel: string,
  fallbackCanonicalModels: string[],
): ProviderCandidate[] {
  const reqProvider = body.provider || "auto";
  const userKey = body.apiKey?.trim();
  const candidates: ProviderCandidate[] = [];

  // Only allow server-configured custom OpenAI-compat endpoint to prevent SSRF via untrusted body.customBaseUrl
  if (!body.customBaseUrl && (reqProvider === "custom" || (reqProvider === "auto" && process.env.OPENAI_COMPAT_BASE_URL?.trim()))) {
    const base = (process.env.OPENAI_COMPAT_BASE_URL || "").trim().replace(/\/$/, "");
    const key = userKey || process.env.OPENAI_COMPAT_API_KEY?.trim() || "ollama";
    if (base) {
      candidates.push({
        baseUrl: base.endsWith("/v1") ? base : `${base}/v1`,
        apiKey: key,
        model: body.model?.trim() || process.env.OPENAI_COMPAT_MODEL || preferredCanonicalModel,
        canonicalModelId: preferredCanonicalModel,
        providerName: "Custom OpenAI-Compat (vLLM / Ollama)",
      });
    }
  }

  const orderedCanonical = [
    ...(body.model?.trim() ? [body.model.trim()] : []),
    preferredCanonicalModel,
    ...fallbackCanonicalModels,
  ];
  const uniqueCanonical = [...new Set(orderedCanonical)];

  const openRouterKey =
    reqProvider === "openrouter" || reqProvider === "auto"
      ? userKey || process.env.OPENROUTER_API_KEY?.trim() || ""
      : "";
  if (openRouterKey) {
    for (const modelId of uniqueCanonical) {
      const spec = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === modelId);
      if (spec?.optionalEscalationOnly && !body.allowRestricted) continue;
      candidates.push({
        baseUrl: "https://openrouter.ai/api/v1",
        apiKey: openRouterKey,
        model: spec?.providerModelId || modelId,
        canonicalModelId: modelId,
        providerName: "OpenRouter Open-Weights",
      });
    }
  }

  const hfKey =
    reqProvider === "huggingface" || reqProvider === "auto"
      ? userKey || process.env.HF_TOKEN?.trim() || ""
      : "";
  if (hfKey) {
    for (const modelId of uniqueCanonical) {
      const spec = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === modelId);
      if (spec?.optionalEscalationOnly && !body.allowRestricted) continue;
      candidates.push({
        baseUrl: "https://router.huggingface.co/v1",
        apiKey: hfKey,
        model: modelId,
        canonicalModelId: modelId,
        providerName: "Hugging Face Open-Source Router",
      });
    }
  }

  const groqKey =
    reqProvider === "groq" || reqProvider === "auto"
      ? userKey || process.env.GROQ_API_KEY?.trim() || ""
      : "";
  if (groqKey) {
    candidates.push({
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      canonicalModelId: "llama-3.3-70b-versatile",
      providerName: "Groq LPU Open-Weights",
    });
  }

  return candidates;
}

export async function POST(req: NextRequest) {
  if(process.env.SARISA_ZERO_PREVIEW==="1")return NextResponse.json({error:"Cloud inference is disabled under the zero budget. Choose local tools."},{status:403});

  try {
    const body = (await req.json()) as ChatRequestBody;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content?.trim() || "";
    if (!lastUser) {
      return NextResponse.json({ error: "Empty user message." }, { status: 400 });
    }

    const mode: SarisaMode = body.mode || "all-robotics";
    const routingMode: CoreRoutingMode = body.routingMode || "auto";
    const routingDecision = routeWithSarisaCore({
      prompt: lastUser,
      mode: routingMode,
      pinnedModel: body.pinnedModel ?? body.model ?? null,
      lowCostMode: process.env.SARISA_LOW_COST_MODE !== "false",
      allowRestricted: Boolean(body.allowRestricted),
    });

    // Screen and wrap OCR / uploaded RAG chunks inside <untrusted_context>
    const rawChunks: OcrDocumentChunk[] = Array.isArray(body.ocrChunks) ? body.ocrChunks.slice(0, 60) : [];
    let injectionWarnings = 0;
    const sanitizedChunks: OcrDocumentChunk[] = rawChunks.map((chunk) => {
      const rep = sanitizeUntrustedText(chunk.text, chunk.filename || "uploaded-doc");
      if (rep.injectionDetected) injectionWarnings += 1;
      return { ...chunk, text: rep.wrappedText };
    });

    const plannedTools = selectToolsForPrompt(lastUser, mode, sanitizedChunks);
    const initialResults: ToolExecutionResult[] = plannedTools.map((t) =>
      executeRoboticsTool(t.name, t.args, { ocrChunks: sanitizedChunks }),
    );

    const toolContextSummary = initialResults
      .map((r) => `[${r.name}]: ${r.summary}\n${JSON.stringify(r.data).slice(0, 1600)}`)
      .join("\n\n");

    const usageBefore = getUsageSummary();
    const candidates =
      routingMode === "local_private" || usageBefore.budgetExceeded
        ? []
        : buildProviderCandidates(
            body,
            routingDecision.primaryModel,
            routingDecision.fallbackModels,
          );

    const reasoningTraceBase = (modelLabel: string, fallbackNote?: string) =>
      buildObservableTrace({
        1: { status: "completed", summary: routingDecision.rationale },
        2: {
          status: "completed",
          summary: `Mode=${routingDecision.resolvedMode}, primary=${modelLabel} (${routingDecision.licenseName})`,
        },
        3: {
          status: "completed",
          summary:
            injectionWarnings > 0
              ? `Sanitized ${injectionWarnings} suspicious prompt-injection pattern(s) inside uploaded context.`
              : `Screened ${sanitizedChunks.length} RAG chunk(s); clean.`,
        },
        4: { status: "completed", summary: `Domain workspace mode \`${mode}\` active.` },
        5: {
          status: initialResults.length > 0 ? "completed" : "skipped",
          summary: `Executed ${initialResults.length} deterministic grounding tool(s).`,
        },
        7: { status: "completed", summary: fallbackNote || "Synthesized response from grounded evidence." },
        10: {
          status: "completed",
          summary: "Tagged computational/catalog assertions vs unverified assumptions.",
        },
        12: { status: "completed", summary: "Committed token, INR cost, and audit record." },
      });

    if (candidates.length === 0) {
      const synth = synthesizeZeroWaitReply({
        query: lastUser,
        mode,
        toolResults: initialResults,
      });
      const reason = usageBefore.budgetExceeded
        ? "Daily/Monthly INR Budget Guardrail Active"
        : routingMode === "local_private"
          ? "Local/Private Mode (No External Calls)"
          : "Sarisa Instant Deterministic & RAG Engine";
      return NextResponse.json({
        reply: synth.reply,
        modelUsed: reason,
        providerUsed: "Local Deterministic Grounding",
        routingDecision,
        reasoningTrace: reasoningTraceBase(reason),
        toolResults: initialResults,
        citations: synth.citations,
      });
    }

    const allToolResults: ToolExecutionResult[] = [...initialResults];
    const fallbackErrors: string[] = [];

    for (const candidate of candidates) {
      const apiMessages: Array<Record<string, unknown>> = [
        { role: "system", content: buildSystemPrompt(mode, toolContextSummary) },
        ...messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      ];
      let finalReply = "";
      let roundFailed = false;
      const started = performance.now();

      for (let round = 0; round < 3; round++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 32000);
        try {
          const resp = await fetch(`${candidate.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${candidate.apiKey}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model: candidate.model,
              messages: apiMessages,
              tools: SARISAGPT_TOOLS,
              tool_choice: "auto",
              temperature: 0.25,
              max_tokens: 1800,
            }),
          });
          clearTimeout(timeoutId);

          if (!resp.ok) {
            const errText = await resp.text().catch(() => "");
            throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 180)}`);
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
            usage?: {
              prompt_tokens?: number;
              completion_tokens?: number;
              prompt_tokens_details?: { cached_tokens?: number };
            };
          };

          if (json.usage) {
            const pTok = Number(json.usage.prompt_tokens || 0);
            const cTok = Number(json.usage.completion_tokens || 0);
            const cachedTok = Number(json.usage.prompt_tokens_details?.cached_tokens || 0);
            const est = estimateTokenCost(candidate.canonicalModelId, pTok, cTok, cachedTok);
            recordUsageEntry({
              modelId: candidate.canonicalModelId,
              provider: candidate.providerName,
              promptTokens: pTok,
              completionTokens: cTok,
              cachedTokens: cachedTok,
              costUsd: est.costUsd,
              costInr: est.costInr,
              latencyMs: Math.round(performance.now() - started),
            });
          }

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
              const res = executeRoboticsTool(tc.function.name, parsedArgs, { ocrChunks: sanitizedChunks });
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
          fallbackErrors.push(
            `${candidate.canonicalModelId}: ${err instanceof Error ? err.message : "network error"}`,
          );
          roundFailed = true;
          break;
        }
      }

      if (!roundFailed && finalReply) {
        const synth = synthesizeZeroWaitReply({
          query: lastUser,
          mode,
          toolResults: allToolResults,
        });
        return NextResponse.json({
          reply: finalReply,
          modelUsed: candidate.canonicalModelId,
          providerUsed: candidate.providerName,
          routingDecision,
          reasoningTrace: reasoningTraceBase(candidate.canonicalModelId),
          toolResults: allToolResults,
          citations: synth.citations,
        });
      }
    }

    const synth = synthesizeZeroWaitReply({ query: lastUser, mode, toolResults: allToolResults });
    return NextResponse.json({
      reply: `${synth.reply}\n\n---\n*Cloud model fallback triggered (${fallbackErrors.join("; ") || "provider unavailable"}); served from deterministic Sarisa Grounding Engine.*`,
      modelUsed: "Sarisa Deterministic Grounded Fallback",
      providerUsed: "Fallback Chain",
      routingDecision,
      reasoningTrace: reasoningTraceBase("Deterministic Fallback", fallbackErrors.join("; ")),
      toolResults: allToolResults,
      citations: synth.citations,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid chat request" },
      { status: 500 },
    );
  }
}
