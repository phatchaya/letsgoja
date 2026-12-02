import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

import { EnvironmentError, validateEnvironment } from "../lib/env-schema.mjs";
export { EnvironmentError, validateEnvironment, PRODUCTION_PROJECT_REF } from "../lib/env-schema.mjs";
export const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Never read .env, .env.production, parent directories, or remembered CLI state. */
/** @param {Record<string, string | undefined>} values */
export function loadSelectedEnvironment(values = process.env, root = workspaceRoot) {
  if (!values.APP_ENV || values.APP_ENV === "local") {
    const file = resolve(root, ".env.local");
    try {
      const parsed = parseEnv(readFileSync(file, "utf8"));
      for (const [key, value] of Object.entries(parsed)) if (values[key] === undefined) values[key] = value;
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  // Next's default dotenv loading must not silently mix APP_ENV deployments.
  values.__NEXT_PROCESSED_ENV = "true";
  return values;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const env = validateEnvironment(loadSelectedEnvironment());
    console.log(`Environment valid: ${env.appEnv}; app ${env.appUrl}; Supabase ${env.supabaseUrl}. Database credentials are hidden.`);
  } catch (error) {
    console.error(error instanceof EnvironmentError ? error.message : "Unable to read workspace environment configuration.");
    process.exitCode = 1;
  }
}
