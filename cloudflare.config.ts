import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "t",
    entrypoint,
    compatibilityDate: "2026-12-31",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    observability: { enabled: true },
    env: {
      DB: bindings.d1({ id: "00000000-0000-4000-8000-000000000000", name: "t" }),
    },
    domains: ["example.com"],
    // Cloudflare Access を迂回されないよう、workers.dev の URL は無効にする
    workersDev: false,
    previewUrls: false,
  },
});
