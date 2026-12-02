import { validateEnvironment } from "./env-schema.mjs";

export type AppEnvironment = "local" | "preview" | "production";

/** Server only. Never import this module from a client component. */
export function getEnv() {
  return validateEnvironment(process.env);
}
