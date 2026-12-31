import { execFile } from "node:child_process";
import { join } from "node:path";
let active = false;
export async function POST(req: Request) {
  const dir = process.env.SARISA_VOICE_DIR;
  if (
    !dir ||
    process.env.SARISA_LOOPBACK_SPEECH !== "1" ||
    req.headers.get("origin") !== "http://127.0.0.1:43139" ||
    req.headers.get("host") !== "127.0.0.1:43139"
  )
    return new Response(null, { status: 403 });
  const lang = req.headers.get("x-sarisa-language");
  const size = Number(req.headers.get("content-length"));
  if (
    !["hi", "te"].includes(lang || "") ||
    req.headers.get("content-type") !== "application/octet-stream" ||
    size < 12800 ||
    size > 960000 ||
    size % 4 !== 0
  )
    return new Response(null, { status: 400 });
  if (active) return new Response(null, { status: 429 });
  active = true;
  try {
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength !== size || req.signal.aborted)
      return new Response(null, { status: 400 });
    return await new Promise<Response>((resolve) => {
      const child = execFile(
        join(dir, "runtime/bin/python"),
        ["scripts/indic-voice.py", "recognize", lang!],
        {
          timeout: 60000,
          maxBuffer: 65536,
          env: { ...process.env, HF_HUB_OFFLINE: "1", OMP_NUM_THREADS: "3" },
        },
        (error, out) => {
          resolve(
            error
              ? new Response(null, { status: 422 })
              : new Response(out, {
                  headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": "no-store",
                  },
                }),
          );
        },
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(Buffer.from(bytes));
      req.signal.addEventListener("abort", () => child.kill(), { once: true });
    });
  } finally {
    active = false;
  }
}
