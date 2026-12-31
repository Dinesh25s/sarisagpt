import { execFile } from "node:child_process";
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (
    process.env.SARISA_LOOPBACK_SPEECH !== "1" ||
    origin !== "http://127.0.0.1:43139" ||
    req.headers.get("host") !== "127.0.0.1:43139"
  )
    return new Response(null, { status: 403 });
  const { text, code } = await req.json();
  if (
    typeof text !== "string" ||
    text.length > 900 ||
    !text.trim() ||
    typeof code !== "string" ||
    !/^[a-z]{2,3}$/.test(code)
  )
    return new Response(null, { status: 400 });
  const dir = process.env.SARISA_VOICE_DIR;
  const indic = !!dir && ["hi", "te"].includes(code);
  return new Promise<Response>((resolve) => {
    const child = execFile(
      indic ? dir + "/runtime/bin/python" : "python3",
      indic
        ? ["scripts/indic-voice.py", "speak", code]
        : ["scripts/device-speech.py", code],
      { encoding: "buffer", maxBuffer: 12000000, timeout: 30000 },
      (err, data) =>
        resolve(
          err || data.length <= 44
            ? new Response(null, { status: 422 })
            : new Response(new Uint8Array(data), {
                headers: {
                  "Content-Type": "audio/wav",
                  "X-Voice": indic ? "Piper" : "eSpeak NG",
                  "Cache-Control": "no-store",
                },
              }),
        ),
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(text);
    req.signal.addEventListener("abort", () => child.kill(), { once: true });
  });
}
