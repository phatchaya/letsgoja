import { lstatSync, readdirSync, unlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const isEnvironmentFile = (name) => name === ".env" || name.startsWith(".env.") || name === ".dev.vars" || name.startsWith(".dev.vars.");

function visitEnvironmentFiles(directory, visit) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (isEnvironmentFile(entry.name)) visit(file);
    // Unresolved symlinks could expose files outside the scanned output tree.
    // Reject them instead of traversing back into source or dependencies.
    else if (entry.isSymbolicLink()) throw new Error("Unexpected artifact symlink.");
    else if (entry.isDirectory()) visitEnvironmentFiles(file, visit);
  }
}

/** Remove copied dotenv files only from generated, deployable OpenNext output. */
export async function sanitizeCloudflareArtifact(outputDirectory) {
  const output = resolve(outputDirectory);
  if (basename(output) !== ".open-next" || !lstatSync(output).isDirectory()) {
    throw new Error("Expected a generated .open-next output directory.");
  }

  // OpenNext's copyEnvFile also copies stale .next/standalone dotenv files.
  // Blocking dotenv loading alone does not stop that separate raw file copy.
  visitEnvironmentFiles(output, (file) => unlinkSync(file));
  visitEnvironmentFiles(output, () => { throw new Error("Generated dotenv file remains in the artifact."); });

  // Fail closed if an adapter upgrade bypasses the env extraction blocker.
  const fallbacks = await import(pathToFileURL(join(output, "cloudflare/next-env.mjs")).href);
  if (Object.keys(fallbacks).sort().join(",") !== "development,production,test" ||
      Object.values(fallbacks).some((values) => !values || typeof values !== "object" || Object.keys(values).length !== 0)) {
    throw new Error("Runtime environment fallbacks must remain empty.");
  }
}
