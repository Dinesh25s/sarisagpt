import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

// Only the availability flag is public. Provider secrets stay in Amplify.
const settings = JSON.parse(readFileSync("amplify.jsonc", "utf8"));
const environment = process.env.AMPLIFY_ENVIRONMENT_NAME;
const providers = (environment ? settings.env[environment] : settings)?.backend
  ?.auth?.socialProviders;
const config: NextConfig = {
  serverExternalPackages: ["onnxruntime-node"],
  outputFileTracingIncludes: {
    "/api/knowledge": [
      "./.models/*.json",
      "./.models/*.onnx",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/" +
        process.arch +
        "/*",
    ],
    "/api/reply": [
      "./.models/*.json",
      "./.models/*.onnx",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/" +
        process.arch +
        "/*",
    ],
  },
  devIndicators: false,
  env: {
    NEXT_PUBLIC_SOCIAL_LOGIN:
      providers?.google?.clientId && providers?.github?.clientId ? "on" : "off",
    NEXT_PUBLIC_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL || "",
    NEXT_PUBLIC_PUBLISHABLE_KEY:
      process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || "",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
export default config;
