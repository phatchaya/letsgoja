import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { EnvironmentError, validateEnvironment, workspaceRoot } from "./check-env.mjs";

try {
  const config = readFileSync(resolve(workspaceRoot, "supabase/config.toml"), "utf8");
  const alternateConfig = ["config.json", "config.jsonc"].some((name) => existsSync(resolve(workspaceRoot, "supabase", name)));
  const envConfig = readdirSync(resolve(workspaceRoot, "supabase")).some((name) => /^\.env(?:\.|$)/.test(name));
  if (!/^project_id\s*=\s*"letsgoja"\s*$/m.test(config) || alternateConfig || envConfig) throw new EnvironmentError("Fix supabase/config.toml project_id to letsgoja and remove alternate config/env overrides before generating local credentials.");
  const file = resolve(workspaceRoot, ".env.local");
  let previous = {};
  try { previous = parseEnv(readFileSync(file, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (previous.APP_ENV && previous.APP_ENV !== "local") throw new EnvironmentError("Refusing to overwrite .env.local because APP_ENV is not local.");
  // Remove inherited Supabase target overrides. Explicit cwd/workdir selects only this stack.
  const cliEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("SUPABASE_")));
  const output = execFileSync(resolve(workspaceRoot, "node_modules/.bin/supabase"), ["status", "--workdir", workspaceRoot, "-o", "json"], { cwd: workspaceRoot, env: cliEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const status = JSON.parse(output);
  const values = {
    APP_ENV: "local", NEXT_PUBLIC_APP_URL: "http://localhost:3001",
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY || status.ANON_KEY,
    DATABASE_URL: status.DB_URL || status.DATABASE_URL,
    SESSION_SECRET: previous.SESSION_SECRET || randomBytes(48).toString("base64url"),
    SUPABASE_PROJECT_REF: "letsgoja", PAYMENTS_MODE: "simulated", LINE_MODE: "mock",
    LINE_PROVIDER_ID: "local-letsgoja", LINE_LIFF_ID: "", LINE_LOGIN_CHANNEL_ID: "",
    LINE_OA_ADD_FRIEND_URL: "", LINE_MESSAGING_CHANNEL_SECRET: "", LINE_MESSAGING_CHANNEL_ACCESS_TOKEN: "",
  };
  validateEnvironment(values);
  const text = "# Generated from the letsgoja local stack only. Never commit this file.\n" + Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n";
  writeFileSync(file, text, { mode: 0o600 });
  chmodSync(file, 0o600);
  console.log("Created workspace .env.local from local Supabase status. Credentials were not printed.");
} catch (error) {
  console.error(error instanceof EnvironmentError ? error.message : "Unable to create local environment. Start this workspace's Supabase stack, then retry. No credentials were printed.");
  process.exitCode = 1;
}
