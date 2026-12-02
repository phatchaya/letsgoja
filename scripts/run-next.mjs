import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { EnvironmentError, loadSelectedEnvironment, validateEnvironment, workspaceRoot } from "./check-env.mjs";
import { copyVoucherOcrAssets } from "./voucher-ocr-assets.mjs";

export async function findAvailablePort(firstPort = 3001) {
  for (let port = firstPort; port < firstPort + 30 && port <= 65535; port++) {
    const available = await new Promise((done) => {
      const server = createServer();
      server.once("error", () => done(false));
      server.listen({ host: "127.0.0.1", port, exclusive: true }, () => server.close(() => done(true)));
    });
    if (available) return port;
  }
  throw new EnvironmentError("No available local app port was found.");
}

/** @param {string} command @param {Record<string, string | undefined>} values */
export async function prepareNextEnvironment(command, values = process.env, root = workspaceRoot) {
  if (!["dev", "build", "start"].includes(command)) throw new EnvironmentError("Use dev, build, or start.");
  loadSelectedEnvironment(values, root);
  const config = validateEnvironment(values);
  let port;
  if (command !== "build") {
    const requestedPort = Number(values.PORT || 3001);
    if (!Number.isInteger(requestedPort) || requestedPort < 1 || requestedPort > 65535) throw new EnvironmentError("PORT must be a valid TCP port.");
    port = config.appEnv === "local" ? await findAvailablePort(requestedPort) : requestedPort;
    if (config.appEnv === "local") values.NEXT_PUBLIC_APP_URL = `http://localhost:${port}`;
    values.PORT = String(port);
  }
  validateEnvironment(values);
  return { values, port };
}

async function main() {
  const command = process.argv[2];
  const { values, port } = await prepareNextEnvironment(command);
  if (command !== "start") copyVoucherOcrAssets(workspaceRoot);
  console.log(`[${values.APP_ENV}] ${command}: ${values.NEXT_PUBLIC_APP_URL}`);
  const args = [resolve(workspaceRoot, "node_modules/next/dist/bin/next"), command];
  if (port) args.push("--hostname", "127.0.0.1", "--port", String(port));
  if (command === "build") args.push("--webpack");
  const child = spawn(process.execPath, args, { cwd: workspaceRoot, env: values, stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.on("error", () => { console.error("Unable to start Next.js. Install this workspace's dependencies first."); process.exitCode = 1; });
  child.on("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof EnvironmentError ? error.message : "Unable to prepare the workspace environment.");
    process.exitCode = 1;
  });
}
