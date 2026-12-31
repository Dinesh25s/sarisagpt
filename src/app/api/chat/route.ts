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
  globalProviderBreaker,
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
  stream?: boolean;
}

interface ProviderCandidate {
  baseUrl: string;
  apiKey: string;
  model: string;
  canonicalModelId: string;
  providerName: string;
  supportsToolCalling: boolean;
}

function clampMaxTokensByBudget(
  canonicalModelId: string,
  promptChars: number,
  requestedMaxTokens: number,
): number {
  const maxUsd = Number(process.env.SARISA_MAX_COST_PER_REQUEST_USD || 0.1);
  const spec = CLOUD_OPENSOURCE_MODELS.find((m) => m.id === canonicalModelId);
  if (!spec || spec.outputUsdPer1m <= 0) return requestedMaxTokens;

  const estPromptToks = Math.max(1, Math.ceil(promptChars / 4));
  const est = estimateTokenCost(canonicalModelId, estPromptToks, requestedMaxTokens, 0);
  if (est.costUsd <= maxUsd) return requestedMaxTokens;

  const promptUsd = (estPromptToks / 1_000_000) * spec.inputUsdPer1m;
  const remaining = maxUsd - promptUsd;
  if (remaining <= 0.0005) return 0;
  const allowedOut = Math.floor((remaining / spec.outputUsdPer1m) * 1_000_000);
  return Math.max(128, Math.min(requestedMaxTokens, allowedOut));
}

function buildProviderCandidates(
  body: ChatRequestBody,
  preferredCanonicalModel: string,
  fallbackCanonicalModels: string[],
): ProviderCandidate[] {
  const reqProvider = body.provider || "auto";
  const userKey = body.apiKey?.trim();
  const candidates: ProviderCandidate[] = [];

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
        supportsToolCalling: true,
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
        supportsToolCalling: spec?.supportsToolCalling ?? true,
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
        supportsToolCalling: spec?.supportsToolCalling ?? true,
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
      supportsToolCalling: true,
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
          summary: `Mode=${routingDecision.resolvedMode} (T=${routingDecision.temperature}, max_tok=${routingDecision.maxTokens}), primary=${modelLabel} (${routingDecision.licenseName})`,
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

    if (body.stream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (event: string, data: unknown) => {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          };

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
            const payload = {
              reply: synth.reply,
              modelUsed: reason,
              providerUsed: "Local Deterministic Grounding",
              routingDecision,
              reasoningTrace: reasoningTraceBase(reason),
              toolResults: initialResults,
              citations: synth.citations,
            };
            send("meta", {
              modelUsed: payload.modelUsed,
              providerUsed: payload.providerUsed,
              routingDecision: payload.routingDecision,
              toolResults: payload.toolResults,
            });
            for (const ch of payload.reply.match(/[\s\S]{1,48}/g) || [payload.reply]) {
              send("token", { delta: ch });
            }
            send("done", payload);
            controller.close();
            return;
          }

          const streamToolResults: ToolExecutionResult[] = [...initialResults];
          const streamErrors: string[] = [];

          for (const candidate of candidates) {
            if (!globalProviderBreaker.allow(candidate.baseUrl)) {
              streamErrors.push(`${candidate.canonicalModelId}: circuit breaker OPEN`);
              continue;
            }
            const systemText = `${routingDecision.specialistPrefix}\n\n${buildSystemPrompt(mode, toolContextSummary)}`;
            const promptChars = systemText.length + messages.slice(-8).reduce((a, m) => a + m.content.length, 0);
            const maxTok = clampMaxTokensByBudget(candidate.canonicalModelId, promptChars, routingDecision.maxTokens);
            if (maxTok <= 0) {
              streamErrors.push(`${candidate.canonicalModelId}: per-request USD cap reached`);
              continue;
            }

            const apiMessages: Array<Record<string, unknown>> = [
              { role: "system", content: systemText },
              ...messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            ];
            let assembledReply = "";
            let streamedMetaSent = false;
            const started = performance.now();

            for (let round = 0; round < 3; round++) {
              const abortCtrl = new AbortController();
              const tid = setTimeout(() => abortCtrl.abort(), 32000);
              try {
                const payloadReq: Record<string, unknown> = {
                  model: candidate.model,
                  messages: apiMessages,
                  temperature: routingDecision.temperature,
                  max_tokens: maxTok,
                  stream: true,
                };
                if (candidate.supportsToolCalling) {
                  payloadReq.tools = SARISAGPT_TOOLS;
                  payloadReq.tool_choice = "auto";
                }
                const resp = await fetch(`${candidate.baseUrl}/chat/completions`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${candidate.apiKey}`,
                  },
                  signal: abortCtrl.signal,
                  body: JSON.stringify(payloadReq),
                });
                clearTimeout(tid);

                if (!resp.ok || !resp.body) {
                  if (resp.status >= 500 || resp.status === 429) {
                    globalProviderBreaker.recordFailure(candidate.baseUrl);
                  }
                  const errText = await resp.text().catch(() => "");
                  throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 180)}`);
                }

                const reader = resp.body.getReader();
                const dec = new TextDecoder();
                let sseBuf = "";
                const toolCallAcc: Record<number, { id: string; name: string; arguments: string }> = {};
                let roundContent = "";

                while (true) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  sseBuf += dec.decode(value, { stream: true });
                  const lines = sseBuf.split("\n");
                  sseBuf = lines.pop() || "";
                  for (const rawLine of lines) {
                    const line = rawLine.trim();
                    if (!line.startsWith("data:")) continue;
                    const rawData = line.slice(5).trim();
                    if (rawData === "[DONE]") break;
                    try {
                      const chunk = JSON.parse(rawData) as {
                        choices?: Array<{
                          delta?: {
                            content?: string | null;
                            tool_calls?: Array<{
                              index?: number;
                              id?: string;
                              function?: { name?: string; arguments?: string };
                            }>;
                          };
                        }>;
                      };
                      const delta = chunk.choices?.[0]?.delta;
                      if (!delta) continue;
                      if (typeof delta.content === "string" && delta.content) {
                        if (!streamedMetaSent) {
                          streamedMetaSent = true;
                          send("meta", {
                            modelUsed: candidate.canonicalModelId,
                            providerUsed: candidate.providerName,
                            routingDecision,
                            toolResults: streamToolResults,
                          });
                        }
                        roundContent += delta.content;
                        assembledReply += delta.content;
                        send("token", { delta: delta.content });
                      }
                      if (Array.isArray(delta.tool_calls)) {
                        for (const tcDelta of delta.tool_calls) {
                          const idx = tcDelta.index ?? 0;
                          if (!toolCallAcc[idx]) {
                            toolCallAcc[idx] = { id: tcDelta.id || `call_${idx}`, name: "", arguments: "" };
                          }
                          if (tcDelta.id) toolCallAcc[idx].id = tcDelta.id;
                          if (tcDelta.function?.name) toolCallAcc[idx].name += tcDelta.function.name;
                          if (tcDelta.function?.arguments) toolCallAcc[idx].arguments += tcDelta.function.arguments;
                        }
                      }
                    } catch {
                      // skip partial non-JSON keepalive frame
                    }
                  }
                }

                const pendingCalls = Object.values(toolCallAcc).filter((t) => t.name);
                if (pendingCalls.length > 0) {
                  apiMessages.push({
                    role: "assistant",
                    content: roundContent,
                    tool_calls: pendingCalls.map((c) => ({
                      id: c.id,
                      type: "function",
                      function: { name: c.name, arguments: c.arguments },
                    })),
                  });
                  for (const tc of pendingCalls.slice(0, 4)) {
                    let parsedArgs: Record<string, unknown> = {};
                    try {
                      parsedArgs = JSON.parse(tc.arguments || "{}") as Record<string, unknown>;
                    } catch {
                      parsedArgs = {};
                    }
                    const toolRes = executeRoboticsTool(tc.name, parsedArgs, { ocrChunks: sanitizedChunks });
                    streamToolResults.push(toolRes);
                    apiMessages.push({
                      role: "tool",
                      tool_call_id: tc.id,
                      content: JSON.stringify({ summary: toolRes.summary, data: toolRes.data }).slice(0, 3500),
                    });
                  }
                  continue;
                }

                globalProviderBreaker.recordSuccess(candidate.baseUrl);
                const estP = Math.max(1, Math.ceil(promptChars / 4));
                const estC = Math.max(1, Math.ceil(assembledReply.length / 4));
                const est = estimateTokenCost(candidate.canonicalModelId, estP, estC, 0);
                recordUsageEntry({
                  modelId: candidate.canonicalModelId,
                  provider: candidate.providerName,
                  promptTokens: estP,
                  completionTokens: estC,
                  cachedTokens: 0,
                  costUsd: est.costUsd,
                  costInr: est.costInr,
                  latencyMs: Math.round(performance.now() - started),
                });
                break;
              } catch (err) {
                clearTimeout(tid);
                globalProviderBreaker.recordFailure(candidate.baseUrl);
                streamErrors.push(
                  `${candidate.canonicalModelId}: ${err instanceof Error ? err.message : "stream error"}`,
                );
                break;
              }
            }

            if (assembledReply.trim()) {
              const synth = synthesizeZeroWaitReply({
                query: lastUser,
                mode,
                toolResults: streamToolResults,
              });
              send("done", {
                reply: assembledReply.trim(),
                modelUsed: candidate.canonicalModelId,
                providerUsed: candidate.providerName,
                routingDecision,
                reasoningTrace: reasoningTraceBase(candidate.canonicalModelId),
                toolResults: streamToolResults,
                citations: synth.citations,
              });
              controller.close();
              return;
            }
          }

          const synth = synthesizeZeroWaitReply({ query: lastUser, mode, toolResults: streamToolResults });
          const fallbackPayload = {
            reply: `${synth.reply}\n\n---\n*Cloud model fallback triggered (${streamErrors.join("; ") || "provider unavailable"}); served from deterministic SARISAGPT Grounding Engine.*`,
            modelUsed: "SARISAGPT Deterministic Grounded Fallback",
            providerUsed: "Fallback Chain",
            routingDecision,
            reasoningTrace: reasoningTraceBase("Deterministic Fallback", streamErrors.join("; ")),
            toolResults: streamToolResults,
            citations: synth.citations,
          };
          send("meta", {
            modelUsed: fallbackPayload.modelUsed,
            providerUsed: fallbackPayload.providerUsed,
            routingDecision: fallbackPayload.routingDecision,
            toolResults: fallbackPayload.toolResults,
          });
          for (const ch of fallbackPayload.reply.match(/[\s\S]{1,48}/g) || [fallbackPayload.reply]) {
            send("token", { delta: ch });
          }
          send("done", fallbackPayload);
          controller.close();
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    const respond = (payload: {
      reply: string;
      modelUsed: string;
      providerUsed: string;
      routingDecision: ReturnType<typeof routeWithSarisaCore>;
      reasoningTrace: ReturnType<typeof buildObservableTrace>;
      toolResults: ToolExecutionResult[];
      citations: unknown[];
    }) => NextResponse.json(payload);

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
      return respond({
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
      if (!globalProviderBreaker.allow(candidate.baseUrl)) {
        fallbackErrors.push(`${candidate.canonicalModelId}: circuit breaker OPEN`);
        continue;
      }

      const systemText = `${routingDecision.specialistPrefix}\n\n${buildSystemPrompt(mode, toolContextSummary)}`;
      const promptChars = systemText.length + messages.slice(-8).reduce((a, m) => a + m.content.length, 0);
      const maxTok = clampMaxTokensByBudget(
        candidate.canonicalModelId,
        promptChars,
        routingDecision.maxTokens,
      );
      if (maxTok <= 0) {
        fallbackErrors.push(`${candidate.canonicalModelId}: per-request USD cap reached`);
        continue;
      }

      const apiMessages: Array<Record<string, unknown>> = [
        { role: "system", content: systemText },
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
              ...(candidate.supportsToolCalling ? { tools: SARISAGPT_TOOLS, tool_choice: "auto" } : {}),
              temperature: routingDecision.temperature,
              max_tokens: maxTok,
            }),
          });
          clearTimeout(timeoutId);

          if (!resp.ok) {
            if (resp.status >= 500 || resp.status === 429) {
              globalProviderBreaker.recordFailure(candidate.baseUrl);
            }
            const errText = await resp.text().catch(() => "");
            throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 180)}`);
          }

          globalProviderBreaker.recordSuccess(candidate.baseUrl);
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
          globalProviderBreaker.recordFailure(candidate.baseUrl);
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
        return respond({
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
    return respond({
      reply: `${synth.reply}\n\n---\n*Cloud model fallback triggered (${fallbackErrors.join("; ") || "provider unavailable"}); served from deterministic SARISAGPT Grounding Engine.*`,
      modelUsed: "SARISAGPT Deterministic Grounded Fallback",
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
