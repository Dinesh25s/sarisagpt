import { buildSync } from "esbuild";
buildSync({
  entryPoints: ["src/lib/ekf-precision-landing.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  minify: true,
  outfile: "public/landing-engine.txt",
});
