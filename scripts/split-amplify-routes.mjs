import { readFile, writeFile } from "node:fs/promises";

const MAX_PATTERN_CHARS = 255;
const manifestPath = new URL("../.amplify/deployment-manifest.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

function splitAlternation(source) {
  const match = source.match(/^\^\/\(\?:(.+)\)\/\?\$$/);
  if (!match) return null;
  const parts = match[1].split("|");
  if (parts.length < 2) return null;

  const chunks = [];
  let current = [];
  const patternFor = (items) => `^/(?:${items.join("|")})/?$`;

  for (const part of parts) {
    const next = [...current, part];
    if (current.length && patternFor(next).length > MAX_PATTERN_CHARS) {
      chunks.push(patternFor(current));
      current = [part];
    } else {
      current = next;
    }
  }
  if (current.length) chunks.push(patternFor(current));
  if (chunks.some((chunk) => chunk.length > MAX_PATTERN_CHARS)) {
    throw new Error(`Could not split Amplify route under ${MAX_PATTERN_CHARS} chars: ${source.slice(0, 80)}`);
  }
  return chunks;
}

const nextRoutes = [];
let splitCount = 0;
for (const route of manifest.routes) {
  const source = route.source || "";
  if (source.length <= MAX_PATTERN_CHARS) {
    nextRoutes.push(route);
    continue;
  }
  const chunks = splitAlternation(source);
  if (!chunks) {
    throw new Error(`Amplify route exceeds ${MAX_PATTERN_CHARS} chars: ${source.slice(0, 120)}`);
  }
  for (const chunk of chunks) {
    nextRoutes.push({ ...route, source: chunk });
  }
  splitCount += 1;
}

manifest.routes = nextRoutes;
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`split ${splitCount} Amplify routes; manifest now has ${manifest.routes.length} routes`);
