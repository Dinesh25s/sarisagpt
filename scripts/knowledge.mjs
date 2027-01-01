import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
await mkdir("public/ocr", { recursive: true });
for (const [from, to] of [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  [
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
    "tesseract-core-lstm.wasm.js",
  ],
  [
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    "eng.traineddata.gz",
  ],
])
  await copyFile("node_modules/" + from, "public/ocr/" + to);
await mkdir(".models", { recursive: true });
for (const [file, hash] of Object.entries({
  "onnx/model_quantized.onnx":
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  "tokenizer.json":
    "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  "tokenizer_config.json":
    "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
})) {
  const path = ".models/" + file.split("/").pop();
  const valid = (bytes) =>
    createHash("sha256").update(bytes).digest("hex") === hash;
  if (await readFile(path).then(valid, () => false)) continue;
  for (const ref of ["751bff37182d3f1213fa05d7196b954e230abad9", "main"]) {
    try {
      const res = await fetch(
        "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/" +
          ref +
          "/" +
          file,
        { signal: AbortSignal.timeout(90000) },
      );
      if (!res.ok) throw Error("Download failed");
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!valid(bytes)) throw Error("Checksum mismatch");
      await writeFile(path, bytes);
      break;
    } catch (e) {
      if (ref === "main")
        throw Error("Cannot verify MiniLM " + file, { cause: e });
    }
  }
}
