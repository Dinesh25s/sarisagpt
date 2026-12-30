import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const srcWorker = path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const destDir = path.join(root, "public", "workers");
const destWorker = path.join(destDir, "pdf.worker.min.mjs");

if (existsSync(srcWorker)) {
  await mkdir(destDir, { recursive: true });
  await copyFile(srcWorker, destWorker);
  console.log("Copied pdf.worker.min.mjs to public/workers/");
} else {
  console.log("pdfjs-dist worker not found yet, skipping copy.");
}
