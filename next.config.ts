import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite e zxing carregam .wasm em tempo de execução; ficam fora do bundle.
  serverExternalPackages: ["@electric-sql/pglite", "zxing-wasm", "sharp", "pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/**": ["./drizzle/**/*", "./samples/**/*", "./node_modules/@electric-sql/pglite/dist/*.{wasm,data}", "./node_modules/zxing-wasm/dist/reader/*.wasm", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/pdfjs-dist/wasm/*"],
  },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ],
    }];
  },
};

export default nextConfig;
