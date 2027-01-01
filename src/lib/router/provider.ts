import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, fetch } from "undici";
import { providers, type Kind } from "../catalog";
import { open } from "./vault";
export type Credential = {
  kid: string;
  kind: Kind;
  endpoint: string;
  sealed: string;
};
export type Failure =
  "invalid" | "cooldown" | "exhausted" | "temporary" | "context" | "rejected";
export class Fault extends Error {
  constructor(
    public code: Failure,
    public reset?: Date,
  ) {
    super(code);
  }
}
export type Part =
  | { type: "usage"; input?: number; output?: number }
  | { type: "text" | "refusal"; text: string }
  | { type: "tool"; name: string; args: string };
export type Call = {
  reasoning?: boolean;
  history?: { prompt: string; answer: string }[];
  pictures?: string[];
  definitions?: ReturnType<typeof import("../chat/tools").definitions>;
  force?: boolean;
  prompt: string;
  system?: string;
  partial: string;
  probe: boolean;
  tools: boolean;
  model: string;
  limit: number;
};
export type Transport = (
  key: Credential,
  call: Call,
  signal: AbortSignal,
) => AsyncIterable<Part>;
export function endpoint(kind: Kind, custom = "") {
  if (kind !== "Custom") return providers[kind];
  const u = new URL(custom);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.port ||
    isIP(u.hostname.replace(/[\[\]]/g, "")) ||
    !u.hostname.includes(".") ||
    u.hostname.endsWith(".local")
  )
    throw Error("Invalid provider");
  return u.href.replace(/\/+$/, "");
}
export function publicIP(ip: string) {
  return (
    isIP(ip) === 4 &&
    ipaddr.parse(ip).range() === "unicast" &&
    !ip.startsWith("168.63.129.")
  );
}
const agent = new Agent({
  connect: {
    family: 4,
    autoSelectFamily: false,
    lookup(host, _opts, cb) {
      lookup(host, { family: 4, all: true }).then(
        (results) => {
          if (!results.length || results.some((x) => !publicIP(x.address)))
            return cb(Error("Non-public host"), "", 4);
          cb(null, results[0].address, 4);
        },
        () => cb(Error("DNS failure"), "", 4),
      );
    },
  },
});
export function classify(status: number, body: string, retry: string | null) {
  const reset = retry
    ? /^\d+$/.test(retry)
      ? new Date(Date.now() + Number(retry) * 1000)
      : new Date(retry)
    : null;
  const until =
    reset && Number.isFinite(reset.getTime()) && reset.getTime() > Date.now()
      ? reset
      : undefined;
  if (/content_filter|safety policy|moderation|blocked_prompt/i.test(body))
    return new Fault("rejected");
  if (status === 401 || status === 403) return new Fault("invalid");
  if (
    status === 402 ||
    /insufficient_quota|billing_hard_limit|credit balance|quota_exceeded|exceeded your current quota/i.test(
      body,
    )
  )
    return new Fault("exhausted", until);
  if (status === 429)
    return new Fault("cooldown", until || new Date(Date.now() + 60000));
  if (status === 408 || status >= 500) return new Fault("temporary");
  if (
    /context_length|too many tokens|context window|prompt is too long/i.test(
      body,
    )
  )
    return new Fault("context");
  return new Fault("rejected");
}
async function request(
  key: Credential,
  path: string,
  signal: AbortSignal,
  body?: unknown,
) {
  const base = endpoint(key.kind, key.endpoint);
  if (base !== key.endpoint) throw new Fault("rejected");
  const secret = open(key.sealed, key.kid + base);
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (key.kind === "Gemini") headers["x-goog-api-key"] = secret;
  else if (key.kind === "Claude") {
    headers["x-api-key"] = secret;
    headers["anthropic-version"] = "2023-06-01";
  } else headers.authorization = "Bearer " + secret;
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers,
    signal,
    redirect: "error",
    dispatcher: agent,
  });
  if (!res.ok)
    throw classify(
      res.status,
      (await res.text()).slice(0, 4096),
      res.headers.get("retry-after"),
    );
  return res;
}
export async function catalog(key: Credential) {
  const names = new Set<string>();
  const signal = AbortSignal.timeout(10000);
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const res = await request(key, "/models" + cursor, signal);
    const list = (await res.json()) as {
      data?: { id: string }[];
      models?: { name: string }[];
      nextPageToken?: string;
      has_more?: boolean;
      last_id?: string;
    };
    for (const model of [
      ...(list.data || []).map((x) => x.id),
      ...(list.models || []).map((x) => x.name.replace(/^models\//, "")),
    ]) {
      if (/^[\w][\w.:/-]{0,180}$/.test(model) && !model.includes(".."))
        names.add(model);
    }
    if (list.nextPageToken)
      cursor = "?pageToken=" + encodeURIComponent(list.nextPageToken);
    else if (list.has_more && list.last_id)
      cursor = "?after_id=" + encodeURIComponent(list.last_id);
    else break;
  }
  return [...names].sort();
}
export function payload(kind: Kind, c: Call) {
  const instruction = c.partial
    ? "Continue immediately from the previous response. Do not repeat any text or call tools."
    : "";
  const history = (c.history || []).flatMap((t) => [
    { role: "user", content: t.prompt },
    { role: "assistant", content: t.answer },
  ]);
  const pictures = (c.pictures || []).map((url) => ({
    url,
    mime: url.slice(5, url.indexOf(";")),
    data: url.slice(url.indexOf(",") + 1),
  }));
  const content =
    !pictures.length || kind === "Gemini"
      ? c.prompt
      : [
          { type: "text", text: c.prompt },
          ...pictures.map((p) =>
            kind === "Claude"
              ? {
                  type: "image",
                  source: { type: "base64", media_type: p.mime, data: p.data },
                }
              : { type: "image_url", image_url: { url: p.url } },
          ),
        ];
  const messages = [
    ...history,
    { role: "user", content },
    ...(c.partial
      ? [
          { role: "assistant", content: c.partial },
          { role: "user", content: instruction },
        ]
      : []),
  ];
  const tool = {
    name: "router_check",
    description: "Verify tool support",
    parameters: {
      type: "object",
      properties: { ok: { type: "boolean" } },
      required: ["ok"],
    },
  };
  const probe = c.tools && c.probe;
  const functions = probe ? [tool] : c.definitions || [];
  const force = probe || c.force;
  if (kind === "Gemini")
    return {
      path:
        "/models/" +
        encodeURIComponent(c.model) +
        ":streamGenerateContent?alt=sse",
      body: {
        ...(c.system
          ? { systemInstruction: { parts: [{ text: c.system }] } }
          : {}),
        contents: messages.map((m, i) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [
            { text: m.content },
            ...(i === history.length
              ? pictures.map((p) => ({
                  inlineData: { mimeType: p.mime, data: p.data },
                }))
              : []),
          ],
        })),
        generationConfig: {
          maxOutputTokens: c.limit,
          ...(c.reasoning && /^gemini-3[.\-]/.test(c.model)
            ? { thinkingConfig: { thinkingLevel: "HIGH" } }
            : {}),
        },
        ...(functions.length
          ? {
              tools: [{ functionDeclarations: functions }],
              toolConfig: {
                functionCallingConfig: { mode: force ? "ANY" : "AUTO" },
              },
            }
          : {}),
      },
    };
  if (kind === "Claude")
    return {
      path: "/messages",
      body: {
        model: c.model,
        messages,
        ...(c.system ? { system: c.system } : {}),
        stream: true,
        max_tokens: c.limit,
        ...(functions.length
          ? {
              tools: functions.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: t.parameters,
              })),
              ...(force
                ? { tool_choice: { type: "tool", name: functions[0].name } }
                : {}),
            }
          : {}),
      },
    };
  return {
    path: "/chat/completions",
    body: {
      model: c.model,
      messages: c.system
        ? [{ role: "system", content: c.system }, ...messages]
        : messages,
      stream: true,
      ...(kind === "OpenAI" && c.reasoning && /^(gpt-5|o[134])/.test(c.model)
        ? { reasoning_effort: "high" }
        : {}),
      [kind === "OpenAI" ? "max_completion_tokens" : "max_tokens"]: c.limit,
      ...(functions.length
        ? {
            tools: functions.map((t) => ({ type: "function", function: t })),
            tool_choice: force ? "required" : "auto",
          }
        : {}),
      ...(kind === "OpenAI" || kind === "OpenRouter"
        ? { stream_options: { include_usage: true } }
        : {}),
      ...(kind === "OpenRouter"
        ? { provider: { data_collection: "deny", allow_fallbacks: false } }
        : {}),
    },
  };
}
export async function* parseStream(
  kind: Kind,
  source: AsyncIterable<Uint8Array>,
): AsyncGenerator<Part> {
  const decoder = new TextDecoder();
  const calls = new Map<number, { name: string; args: string }>();
  function entry(i: number) {
    if (!calls.has(i)) calls.set(i, { name: "", args: "" });
    if (calls.size > 5) throw new Fault("rejected");
    return calls.get(i)!;
  }
  let pending = "",
    size = 0,
    complete = false;
  for await (const chunk of source) {
    size += chunk.length;
    if (size > 2_000_000) throw new Fault("rejected");
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (data === "[DONE]") {
        complete = true;
        break;
      }
      const json = JSON.parse(data);
      if (json.error) {
        if (/content_filter|safety|moderation|blocked_prompt/i.test(data)) {
          yield {
            type: "refusal",
            text: "The provider declined this request.",
          };
          return;
        }
        throw classify(Number(json.error.code) || 500, data, null);
      }
      const usage =
        json.usageMetadata ||
        json.usage ||
        json.message?.usage ||
        json.x_groq?.usage;
      if (usage) {
        const input =
          usage.prompt_tokens ?? usage.promptTokenCount ?? usage.input_tokens;
        const output =
          usage.completion_tokens ??
          usage.output_tokens ??
          (usage.totalTokenCount != null && input != null
            ? usage.totalTokenCount - input
            : usage.candidatesTokenCount);
        yield { type: "usage", input, output };
      }
      const choice = json.choices?.[0],
        candidate = json.candidates?.[0];
      const stop =
        candidate?.finishReason ||
        choice?.finish_reason ||
        json.delta?.stop_reason;
      if (
        json.promptFeedback?.blockReason ||
        choice?.delta?.refusal ||
        [
          "content_filter",
          "refusal",
          "SAFETY",
          "RECITATION",
          "PROHIBITED_CONTENT",
          "BLOCKLIST",
          "SPII",
        ].includes(stop)
      ) {
        yield {
          type: "refusal",
          text: choice?.delta?.refusal || "The provider declined this request.",
        };
        return;
      }
      if (kind === "Gemini") {
        for (const part of candidate?.content?.parts || []) {
          if (part.text && !part.thought)
            yield { type: "text", text: part.text };
          if (part.functionCall) {
            const t = entry(calls.size);
            t.name = part.functionCall.name;
            t.args = JSON.stringify(part.functionCall.args || {});
          }
        }
        if (stop) complete = true;
      } else if (kind === "Claude") {
        if (json.type === "message_stop") complete = true;
        if (json.content_block?.type === "tool_use")
          entry(json.index).name = json.content_block.name;
        if (json.delta?.partial_json)
          entry(json.index).args += json.delta.partial_json;
        if (json.delta?.text) yield { type: "text", text: json.delta.text };
      } else {
        for (const call of choice?.delta?.tool_calls || []) {
          const t = entry(call.index ?? 0);
          if (call.function?.name) t.name += call.function.name;
          if (call.function?.arguments) t.args += call.function.arguments;
        }
        if (typeof choice?.delta?.content === "string" && choice.delta.content)
          yield { type: "text", text: choice.delta.content };
      }
      if (["MAX_TOKENS", "length", "max_tokens"].includes(stop))
        throw new Fault("rejected");
    }
    if (complete) break;
  }
  if (!complete) throw new Fault("temporary");
  for (const { name, args } of calls.values())
    if (name) yield { type: "tool", name, args: args || "{}" };
}
export const stream: Transport = async function* (key, call, signal) {
  const { path, body } = payload(key.kind, call);
  const res = await request(key, path, signal, body);
  if (!res.body) throw new Fault("temporary");
  yield* parseStream(key.kind, res.body);
};
