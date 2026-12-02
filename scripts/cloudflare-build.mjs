import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { EnvironmentError, loadSelectedEnvironment, validateEnvironment, workspaceRoot } from "./check-env.mjs";
import { sanitizeCloudflareArtifact } from "./cloudflare-artifact.mjs";

try {
  const values = loadSelectedEnvironment();
  const config = validateEnvironment(values);
  const args = ["--import", resolve(workspaceRoot, "scripts/opennext-env-isolation.mjs"), resolve(workspaceRoot, "node_modules/@opennextjs/cloudflare/dist/cli/index.js"), "build", "--config", resolve(workspaceRoot, "wrangler.jsonc")];
  if (config.appEnv !== "local") args.push("--env", config.appEnv);
  console.log(`[${config.appEnv}] Building a Cloudflare Worker bundle. This command does not deploy or create cloud resources.`);
  const child = spawn(process.execPath, args, { cwd: workspaceRoot, env: { ...values, WRANGLER_SEND_METRICS: "false" }, stdio: "inherit" });
  child.on("error", () => { console.error("Unable to run OpenNext. Install this workspace's dependencies first."); process.exitCode = 1; });
  child.on("exit", async (code) => {
    process.exitCode = code ?? 1;
    if (code !== 0) return;
    try {
      await sanitizeCloudflareArtifact(resolve(workspaceRoot, ".open-next"));
      console.log("Cloudflare artifact verified: dotenv files removed and runtime environment fallbacks empty.");
    } catch {
      console.error("Cloudflare artifact verification failed. Do not deploy this output.");
      process.exitCode = 1;
    }
  });
} catch (error) {
  console.error(error instanceof EnvironmentError ? error.message : "Unable to prepare Cloudflare build configuration.");
  process.exitCode = 1;
}
