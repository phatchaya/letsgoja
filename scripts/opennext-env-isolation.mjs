import { registerHooks } from "node:module";

// OpenNext 1.20.19 compiles every .env* file into next-env.mjs independently
// of Next's __NEXT_PROCESSED_ENV flag, including secrets. Block that one file
// input at the adapter boundary; selected process.env values still reach Next
// for NEXT_PUBLIC_* inlining, and Worker bindings provide runtime values.
// Keep the integration regression when upgrading the pinned OpenNext package.
const extractorUrl = new URL("./dist/cli/utils/extract-project-env-vars.js", import.meta.resolve("@opennextjs/cloudflare/package.json")).href;

registerHooks({
  load(url, context, nextLoad) {
    if (url !== extractorUrl) return nextLoad(url, context);
    return {
      format: "module",
      shortCircuit: true,
      source: "export function extractProjectEnvVars() { return {}; }",
    };
  },
});
