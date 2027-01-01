import { z } from "zod";
import { currentUser } from "@/lib/session";
import { providers } from "@/lib/catalog";
import { store } from "@/lib/router/db";
import { open } from "@/lib/router/vault";
import { readBody } from "@/lib/router/body";
import { month } from "@/lib/router/route";
const model = "gemini-3.8-flash-lite-tts",
  maxOutputTokens = 1024;
const body = z
  .object({
    text: z.string().trim().min(1).max(500),
    voice: z.enum(["Kore", "Charon"]),
  })
  .strict();
export async function POST(req: Request) {
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return new Response(null, { status: 403 });
  const user = await currentUser();
  if (!user) return new Response(null, { status: 403 });
  const input = body.safeParse(await readBody(req, 4096).catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const { text, voice } = input.data;
  const hold = 2048 + 12 * maxOutputTokens;
  try {
    const job = await store.transaction(async (q) => {
      const [limits] = await q<{ budget: number; rpm: number }>(
        "select * from sarisa.limits for update",
      );
      const [key] = await q<{ id: string; sealed: string }>(
        `select k.id,k.sealed from sarisa.keys k join sarisa.providers p on p.id=k.provider
where p.endpoint=$1 and p.personal and k.enabled and k.tts_paid and k.health='working'
and exists(select 1 from sarisa.members where owner_id=$2 and not disabled)
and (select count(*) from sarisa.usage_events where owner_id=$2 and created_at>now()-interval '1 minute')<$3
and (select coalesce(sum(micros),0) from sarisa.usage_events where created_at>=${month})+$4 <= $5
and clock_timestamp()+interval '1 minute'<${month}+interval '1 month' limit 1 for share of k,p`,
        [providers.Gemini, user.id, limits.rpm, hold, limits.budget],
      );
      if (!key) return;
      const [event] = await q<{ id: string }>(
        "insert into sarisa.usage_events(owner_id,reply,kid,model,micros) values($1,$2,$3,$4,$5) returning id",
        [user.id, crypto.randomUUID(), key.id, model, hold],
      );
      return { ...event, secret: open(key.sealed, key.id + providers.Gemini) };
    });
    if (!job) return new Response(null, { status: 429 });
    const response = await fetch(
      providers.Gemini + "/models/" + model + ":generateContent",
      {
        method: "POST",
        redirect: "error",
        headers: {
          "x-goog-api-key": job.secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            maxOutputTokens,
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
          },
        }),
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(9000)]),
      },
    );
    if (!response.ok) throw Error();
    const data = await response.json(),
      audio = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    const wav = Buffer.from(audio.data, "base64");
    if (
      wav.toString("ascii", 0, 4) !== "RIFF" ||
      data.candidates[0].finishReason !== "STOP"
    )
      throw Error();
    const usage = data.usageMetadata;
    const cost =
      usage?.promptTokenCount +
      12 * (usage?.totalTokenCount - usage?.promptTokenCount);
    await store.query(
      "update sarisa.usage_events set outcome='success',micros=$2 where id=$1",
      [
        job.id,
        Number.isSafeInteger(cost) && cost > 0 ? Math.min(hold, cost) : hold,
      ],
    );
    return new Response(new Uint8Array(wav), {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
