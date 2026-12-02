import { spawn } from "node:child_process";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { workspaceRoot } from "./check-env.mjs";

// This wrapper deliberately has no remote command or arbitrary-flag passthrough.
const command = process.argv[2];
if (!["start", "stop"].includes(command) || process.argv.length !== 3) {
  console.error("Use: node scripts/supabase-local.mjs start|stop. Only the letsgoja local stack is supported.");
  process.exitCode = 1;
} else {
  try {
    const config = readFileSync(resolve(workspaceRoot, "supabase/config.toml"), "utf8");
    const alternateConfig = ["config.json", "config.jsonc"].some((name) => existsSync(resolve(workspaceRoot, "supabase", name)));
    const envConfig = readdirSync(resolve(workspaceRoot, "supabase")).some((name) => /^\.env(?:\.|$)/.test(name));
    if (!/^project_id\s*=\s*"letsgoja"\s*$/m.test(config) || alternateConfig || envConfig) throw new Error("unexpected local config");
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("SUPABASE_") && !key.startsWith("CLOUDFLARE_")));
    const child = spawn(resolve(workspaceRoot, "node_modules/.bin/supabase"), [command, "--workdir", workspaceRoot], { cwd: workspaceRoot, env, stdio: ["inherit", "pipe", "pipe"] });
    const redact = (line) => line.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database URL hidden]").replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "[key hidden]").replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[token hidden]");
    for (const stream of [child.stdout, child.stderr]) {
      let pending = "";
      stream.on("data", (chunk) => {
        pending += chunk.toString();
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() || "";
        for (const line of lines) console.log(redact(line));
      });
      stream.on("end", () => { if (pending) console.log(redact(pending)); });
    }
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
    child.on("error", () => { console.error("Unable to run this workspace's Supabase CLI. Install dependencies and start Docker first."); process.exitCode = 1; });
    child.on("exit", (code) => { process.exitCode = code ?? 1; });
  } catch {
    console.error("Use only supabase/config.toml with project_id letsgoja; remove alternate Supabase config/env overrides before running local commands.");
    process.exitCode = 1;
  }
}
