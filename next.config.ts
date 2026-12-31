import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    "/api/code": ["./src/lib/**", "./src/data/**"],
  },
  outputFileTracingExcludes: {
    "/**": [
      ".venv/**",
      "sarisa/**",
      "api/**",
      "workers/**",
      "benchmarks/**",
      "infrastructure/**",
      "docs/**",
      "tests/python/**",
    ],
  },
  webpack: (config) => {
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      "onnxruntime-node": false,
      sharp: false,
      canvas: false,
    };
    return config;
  },
};

export default nextConfig;
