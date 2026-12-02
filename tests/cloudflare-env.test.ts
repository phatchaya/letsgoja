import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const workspace = resolve(import.meta.dirname, "..");
const openNextEntry = pathToFileURL(resolve(workspace, "node_modules/@opennextjs/cloudflare/dist/cli/index.js")).href;
const compileEnvModule = pathToFileURL(resolve(workspace, "node_modules/@opennextjs/cloudflare/dist/cli/build/open-next/compile-env-files.js")).href;
const buildHelperModule = pathToFileURL(resolve(workspace, "node_modules/@opennextjs/aws/dist/build/helper.js")).href;
const artifactModule = pathToFileURL(resolve(workspace, "scripts/cloudflare-artifact.mjs")).href;
const preview = {
  APP_ENV: "preview",
  NEXT_PUBLIC_APP_URL: "https://preview.letsgoja.example",
  NEXT_PUBLIC_SUPABASE_URL: "https://independentpreviewref.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_explicit_preview",
  DATABASE_URL: "postgresql://postgres:explicit-preview-db@db.independentpreviewref.supabase.co:5432/postgres",
  SESSION_SECRET: "explicit-preview-secret-with-more-than-32-characters",
  LINE_MODE: "disabled",
  PAYMENTS_MODE: "simulated",
};

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "letsgoja-cloudflare-env-"));
  // Replace only the expensive CLI entry. The real launcher and installed
  // OpenNext env compiler still run, exposing the separate dotenv read.
  const preload = join(root, "fixture-preload.mjs");
  writeFileSync(preload, `
    import { registerHooks } from "node:module";
    registerHooks({ load(url, context, nextLoad) {
      if (url === ${JSON.stringify(artifactModule)}) {
        return { format: "module", shortCircuit: true, source: ${JSON.stringify(`
          import { sanitizeCloudflareArtifact as original } from ${JSON.stringify(artifactModule + "?fixture-original")};
          export function sanitizeCloudflareArtifact() {
            return original(process.env.CLOUDFLARE_ENV_TEST_ROOT + "/.open-next");
          }
        `)} };
      }
      if (url !== ${JSON.stringify(openNextEntry)}) return nextLoad(url, context);
      return { format: "module", shortCircuit: true, source: ${JSON.stringify(`
        import { copyFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
        import { compileEnvFiles } from ${JSON.stringify(compileEnvModule)};
        import { copyEnvFile } from ${JSON.stringify(buildHelperModule)};
        const root = process.env.CLOUDFLARE_ENV_TEST_ROOT;
        const output = root + "/.open-next";
        compileEnvFiles({ appPath: root, monorepoRoot: root, outputDir: output });
        // Reproduce the real OpenNext standalone dotenv copy, including a
        // stale standalone file that survives from a preceding Next build.
        mkdirSync(root + "/.next/standalone", { recursive: true });
        copyFileSync(root + "/.env.production", root + "/.next/standalone/.env.production");
        mkdirSync(output + "/server-functions/default", { recursive: true });
        copyEnvFile(root, "", output + "/server-functions/default");
        mkdirSync(output + "/server-functions/default/nested", { recursive: true });
        copyFileSync(root + "/.env", output + "/server-functions/default/.env");
        copyFileSync(root + "/.env.local", output + "/server-functions/default/nested/.env.local");
        copyFileSync(root + "/.env.local", output + "/server-functions/default/nested/.dev.vars.production");
        if (process.env.CLOUDFLARE_ENV_TEST_DIRECTORY_SYMLINK) {
          symlinkSync(root, output + "/source-reference", "dir");
        }
        writeFileSync(output + "/worker.js", "export default {};\\n");
        if (process.env.CLOUDFLARE_ENV_TEST_INVALID_FALLBACK) {
          writeFileSync(output + "/cloudflare/next-env.mjs", 'export const production = { SESSION_SECRET: "fixture-secret-must-not-print" }; export const development = {}; export const test = {};');
        }
        writeFileSync(root + "/build-input.json", JSON.stringify({
          appEnv: process.env.APP_ENV,
          appUrl: process.env.NEXT_PUBLIC_APP_URL,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
          processed: process.env.__NEXT_PROCESSED_ENV,
        }));
      `)} };
    } });
  `);
  for (const filename of [".env", ".env.local", ".env.production", ".env.production.local", ".env.development.local", ".env.test.local"]) {
    writeFileSync(join(root, filename), `APP_ENV=local\nDATABASE_URL=postgresql://local-file-must-never-bundle\nSESSION_SECRET=local-file-secret-must-never-bundle\nNEXT_PUBLIC_APP_URL=http://localhost:3001\nUNRELATED_PRIVATE_KEY=also-must-not-bundle\n`);
  }
  return {
    root,
    run(values: Record<string, string> = preview) {
      return spawnSync(process.execPath, [resolve(workspace, "scripts/cloudflare-build.mjs")], {
        cwd: workspace,
        env: { ...process.env, ...values, CLOUDFLARE_ENV_TEST_ROOT: root, NODE_OPTIONS: `--import=${pathToFileURL(preload).href}` },
        encoding: "utf8",
      });
    },
    cleanup() { rmSync(root, { recursive: true, force: true }); },
  };
}

test("Cloudflare build excludes every dotenv value from all runtime fallback bundles", async () => {
  const build = fixture();
  try {
    const result = build.run();
    assert.equal(result.status, 0, result.stderr);
    const input = JSON.parse(readFileSync(join(build.root, "build-input.json"), "utf8"));
    assert.deepEqual(input, {
      appEnv: "preview",
      appUrl: "https://preview.letsgoja.example",
      supabaseUrl: "https://independentpreviewref.supabase.co",
      publishableKey: "sb_publishable_explicit_preview",
      processed: "true",
    });
    const compiled = await import(pathToFileURL(join(build.root, ".open-next/cloudflare/next-env.mjs")).href);
    assert.deepEqual({ production: compiled.production, development: compiled.development, test: compiled.test }, {
      production: {}, development: {}, test: {},
    });
  } finally { build.cleanup(); }
});

test("Cloudflare build removes copied dotenv files, including production Next standalone output", () => {
  const build = fixture();
  try {
    const sourceBefore = readFileSync(join(build.root, ".env.production"), "utf8");
    const result = build.run();
    assert.equal(result.status, 0, result.stderr);
    for (const name of [".env", ".env.production", "nested/.env.local", "nested/.dev.vars.production"]) {
      assert.throws(() => readFileSync(join(build.root, ".open-next/server-functions/default", name)), { code: "ENOENT" });
    }
    assert.equal(readFileSync(join(build.root, ".env.production"), "utf8"), sourceBefore);
    assert.equal(readFileSync(join(build.root, ".open-next/worker.js"), "utf8"), "export default {};\n");
  } finally { build.cleanup(); }
});

test("Cloudflare build fails without traversing artifact symlinks into source dotenv files", () => {
  const build = fixture();
  try {
    const sourceBefore = readFileSync(join(build.root, ".env.production"), "utf8");
    const result = build.run({ ...preview, CLOUDFLARE_ENV_TEST_DIRECTORY_SYMLINK: "1" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Cloudflare artifact verification failed/);
    assert.equal(readFileSync(join(build.root, ".env.production"), "utf8"), sourceBefore);
  } finally { build.cleanup(); }
});

test("Cloudflare build fails when OpenNext emits runtime environment fallbacks", () => {
  const build = fixture();
  try {
    const result = build.run({ ...preview, CLOUDFLARE_ENV_TEST_INVALID_FALLBACK: "1" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Cloudflare artifact verification failed/);
    assert.doesNotMatch(result.stderr, /fixture-secret-must-not-print/);
  } finally { build.cleanup(); }
});

test("Cloudflare build rejects an invalid APP_ENV before invoking OpenNext", () => {
  const build = fixture();
  try {
    const result = build.run({ ...preview, APP_ENV: "invalid" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /APP_ENV must be local, preview, or production/);
    assert.doesNotMatch(result.stderr, /explicit-preview-db|explicit-preview-secret/);
    assert.throws(() => readFileSync(join(build.root, "build-input.json")), { code: "ENOENT" });
  } finally { build.cleanup(); }
});
