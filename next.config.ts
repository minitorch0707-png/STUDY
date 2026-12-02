import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The desktop app bundles a self-contained server build (see scripts/prepare-desktop.mjs).
  output: process.env.LECTURELAB_STANDALONE === "1" ? "standalone" : undefined,
  // The data folder is chosen at runtime, which makes the bundler think the whole
  // project might be needed. Keep source, docs, tests and the desktop shell out of the server bundle.
  outputFileTracingExcludes: {
    "*": ["./desktop/**", "./docs/**", "./demo/**", "./tests/**", "./test-fixtures/**", "./scripts/**", "./src/**", "./data/**", "./*.md", "./install.sh", "./tsconfig*", "./eslint.config.mjs", "./vitest.config.mts", "./.github/**", "./.git/**", "./.env*", "./.next/cache/**"],
  },
  // Native / heavy server-only libraries are loaded straight from node_modules
  // instead of being bundled.
  // Speech-to-text loads ONNX Runtime's native engine at runtime, which the file
  // tracer can't see; include it explicitly (the desktop build then keeps only
  // the engine for its own platform, see scripts/prepare-desktop.mjs).
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/onnxruntime-node/**", "./node_modules/onnxruntime-common/**"],
    // Listen mode reads its voice files from disk at runtime: ship the four the app offers.
    "/api/tts": ["./node_modules/kokoro-js/voices/{af_heart,af_bella,af_nicole,bf_emma,am_fenrir,am_michael,bm_george}.bin"],
  },
  serverExternalPackages: ["better-sqlite3", "unpdf", "mammoth", "jszip", "cfb", "word-extractor", "anki-apkg-export", "@huggingface/transformers", "onnxruntime-node", "sharp", "kokoro-js", "phonemizer"],

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
