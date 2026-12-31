import { execFile } from "node:child_process";
import { protect } from "@/lib/translation";
import locales from "@/data/locales.json";
export async function POST(req: Request) {
  const adapter = process.env.SARISA_LOCAL_INDIC_TRANSLATOR;
  if (
    !adapter ||
    req.headers.get("origin") !== "http://127.0.0.1:43139" ||
    req.headers.get("host") !== "127.0.0.1:43139"
  )
    return Response.json(
      {
        error:
          "No approved local IndicTrans2 adapter installed. Original text retained.",
      },
      { status: 503 },
    );
  const { text, source, target } = await req.json();
  const tags = locales.flatMap((row) => row[2].split("|"));
  if (
    !tags.includes(source) ||
    !tags.includes(target) ||
    source === target ||
    ![source, target].includes("eng_Latn") ||
    typeof text !== "string" ||
    text.length > 2000 ||
    !text.trim() ||
    text.includes("SARISATOKEN")
  )
    return Response.json(
      {
        error: "Select English and one Indic language. Limit 2,000 characters.",
      },
      { status: 400 },
    );
  const { masked, restore } = protect(text);
  return new Promise<Response>((resolve) => {
    const proc = execFile(
      adapter,
      [],
      { timeout: 45000, maxBuffer: 32000 },
      (err, out) => {
        try {
          if (err || !out.trim()) throw Error();
          resolve(
            Response.json(
              { text: restore(out.trim()) },
              { headers: { "Cache-Control": "no-store" } },
            ),
          );
        } catch {
          resolve(
            Response.json(
              {
                error:
                  "Translation unavailable or technical values changed. Original retained.",
              },
              { status: 422 },
            ),
          );
        }
      },
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(JSON.stringify({ source, target, text: masked }));
    req.signal.addEventListener("abort", () => proc.kill(), { once: true });
  });
}
