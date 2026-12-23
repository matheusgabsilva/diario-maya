import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "diario-maya",
    entrypoint,
    compatibilityDate: "2026-12-23",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["maya.matheusgabsilva.digital"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    env: {
      DB: bindings.d1({
        id: "195daa15-61a7-4ca1-8b42-a3c3237c2ca1",
        name: "diario-maya-db",
      }),
      SESSION_SECRET: bindings.secret(),
    },
  },
});
