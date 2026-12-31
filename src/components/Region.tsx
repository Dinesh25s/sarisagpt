import { useRef, useState, type PointerEvent } from "react";
import { ingestFileWithOcr } from "@/lib/ocr-client";
import { paper, type Paper } from "@/lib/review";
export function Region({
  language,
  append,
}: {
  language: string;
  append: (items: Paper[]) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<ImageBitmap | null>(null),
    start = useRef<number[] | null>(null);
  const [name, title] = useState(""),
    [digest, hash] = useState(""),
    [box, crop] = useState<number[]>([]),
    [reading, wait] = useState(false),
    [message, tell] = useState(""),
    [text, show] = useState(""),
    [note, edit] = useState("");
  async function load(file: File) {
    title("");
    show("");
    crop([]);
    tell("");
    wait(true);
    try {
      if (
        file.size > 12000000 ||
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 16000000) {
        bitmap.close();
        throw Error();
      }
      const c = canvas.current;
      if (!c) {
        bitmap.close();
        return;
      }
      image.current?.close();
      image.current = bitmap;
      c.width = bitmap.width;
      c.height = bitmap.height;
      c.getContext("2d")!.drawImage(bitmap, 0, 0);
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        await file.arrayBuffer(),
      );
      hash(
        Array.from(new Uint8Array(bytes), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join(""),
      );
      title(file.name);
    } catch {
      tell("Choose a PNG, WebP or JPEG under 12 MB and 16 megapixels.");
    } finally {
      wait(false);
    }
  }
  function point(e: PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      r = c.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(
          c.width,
          Math.round(((e.clientX - r.left) * c.width) / r.width),
        ),
      ),
      Math.max(
        0,
        Math.min(
          c.height,
          Math.round(((e.clientY - r.top) * c.height) / r.height),
        ),
      ),
    ];
  }
  function draw(e: PointerEvent<HTMLCanvasElement>) {
    if (!start.current || !image.current || reading) return;
    const [x, y] = point(e),
      [u, v] = start.current;
    const rect = [
      Math.min(x, u),
      Math.min(y, v),
      Math.abs(x - u),
      Math.abs(y - v),
    ] as const;
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.drawImage(image.current, 0, 0);
    ctx.strokeStyle = "#7047ed";
    ctx.lineWidth = Math.max(2, ctx.canvas.width / 300);
    ctx.strokeRect(...rect);
    crop([...rect]);
  }
  async function read() {
    if (!image.current) return;
    wait(true);
    tell("");
    show("");
    try {
      const c = document.createElement("canvas");
      const [x, y, w, h] = box;
      c.width = w;
      c.height = h;
      c.getContext("2d")!.drawImage(image.current, x, y, w, h, 0, 0, w, h);
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject())),
      );
      const r = await ingestFileWithOcr({
        file: new File([blob], "region.png", { type: "image/png" }),
        enableVectors: false,
        languages:
          language === "te-IN"
            ? "tel+eng"
            : language === "hi-IN"
              ? "hin+eng"
              : "eng",
      });
      const raw = r.chunks.map((c) => c.text).join(" ");
      show(raw);
      edit(raw);
      tell(
        "OCR confidence " +
          r.doc.avgConfidence +
          "%. Verify decimal points, axes, symbols and units against the highlighted area.",
      );
    } catch {
      tell("No reliable transcription. Try a tighter selection.");
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Inspect a graph or equation</summary>
      <p>
        Choose a local image and drag across a region. Save its original OCR,
        pixel coordinates and your correction. The image itself stays in memory.
      </p>
      <input
        disabled={reading}
        type="file"
        aria-label="Figure image"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
      <canvas
        hidden={!name}
        style={{ maxWidth: "100%", touchAction: "none", cursor: "crosshair" }}
        ref={canvas}
        onPointerDown={(e) => {
          if (reading) return;
          show("");
          tell("");
          start.current = point(e);
          e.currentTarget.setPointerCapture(e.pointerId);
          draw(e);
        }}
        onPointerMove={draw}
        onPointerCancel={() => {
          start.current = null;
        }}
        onPointerUp={(e) => {
          draw(e);
          start.current = null;
        }}
      />
      {name && (
        <button
          className="cta"
          disabled={reading || !(box[2] > 8 && box[3] > 8)}
          onClick={read}
        >
          {reading ? "Reading…" : "Read selected region"}
        </button>
      )}
      {message && <p>{message}</p>}
      {text && (
        <>
          <blockquote>{text}</blockquote>
          <textarea
            aria-label="Corrected transcription"
            value={note}
            onChange={(e) => edit(e.target.value)}
          />
          <button
            className="cta"
            disabled={!note.trim()}
            onClick={() =>
              append([
                {
                  ...paper(crypto.randomUUID(), name),
                  origin: "Figure",
                  scope: "OCR region",
                  locator: "x, y, width, height in px · " + box.join(", "),
                  version: digest + ":" + box.join(","),
                  body: text,
                  notes: note,
                },
              ])
            }
          >
            Save region for review
          </button>
        </>
      )}
    </details>
  );
}
