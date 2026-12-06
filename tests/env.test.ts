import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { validateEnvironment, loadSelectedEnvironment } from "../scripts/check-env.mjs";
import { prepareNextEnvironment } from "../scripts/run-next.mjs";

const local = {
  APP_ENV: "local", NEXT_PUBLIC_APP_URL: "http://localhost:3001",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55421",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "local-public-example",
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:55422/postgres",
  SESSION_SECRET: "test-secret-with-more-than-thirty-two-characters",
  LINE_MODE: "mock", PAYMENTS_MODE: "simulated",
};
const productionRef = "nsuftclahdomrlhfkmmg";
const preview = {
  ...local, APP_ENV: "preview", NEXT_PUBLIC_APP_URL: "https://preview.letsgoja.example",
  NEXT_PUBLIC_SUPABASE_URL: "https://independentpreviewref.supabase.co",
  DATABASE_URL: "postgresql://postgres:secret@db.independentpreviewref.supabase.co:5432/postgres",
  LINE_MODE: "disabled",
};

test("local accepts loopback app, API and PostgreSQL independently", () => {
  const config = validateEnvironment(local);
  assert.equal(config.appEnv, "local");
  assert.equal(config.appUrl, "http://localhost:3001");
  assert.equal(config.supabaseUrl, "http://127.0.0.1:55421");
});

test("Opn test mode rejects live keys and production",()=>{
  assert.equal(validateEnvironment({...local,PAYMENTS_MODE:'opn_test',OPN_TEST_SECRET_KEY:'skey_test_abc123'}).paymentsMode,'opn_test');
  assert.throws(()=>validateEnvironment({...local,PAYMENTS_MODE:'opn_test',OPN_TEST_SECRET_KEY:'skey_live_abc123'}),/OPN_TEST_SECRET_KEY/);
  const production={...preview,APP_ENV:'production',NEXT_PUBLIC_APP_URL:'https://letsgoja.app',NEXT_PUBLIC_SUPABASE_URL:`https://${productionRef}.supabase.co`,DATABASE_URL:`postgresql://postgres.${productionRef}:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`,PAYMENTS_MODE:'opn_test',OPN_TEST_SECRET_KEY:'skey_test_abc123'};
  assert.throws(()=>validateEnvironment(production),/APP_ENV=local/);
});

for (const appEnv of ["local", "preview"]) {
  const base = appEnv === "local" ? local : preview;
  test(`${appEnv} rejects the production Supabase API`, () => {
    assert.throws(() => validateEnvironment({ ...base, NEXT_PUBLIC_SUPABASE_URL: `https://${productionRef}.supabase.co` }), /NEXT_PUBLIC_SUPABASE_URL.*production/i);
  });
  test(`${appEnv} rejects a production direct database`, () => {
    assert.throws(() => validateEnvironment({ ...base, DATABASE_URL: `postgresql://postgres:never-log-me@db.${productionRef}.supabase.co:5432/postgres` }), /DATABASE_URL.*production/i);
  });
  test(`${appEnv} rejects production pooler username`, () => {
    assert.throws(() => validateEnvironment({ ...base, DATABASE_URL: `postgresql://postgres.${productionRef}:never-log-me@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres` }), /DATABASE_URL.*production/i);
  });
  test(`${appEnv} rejects an explicitly declared production project`, () => {
    assert.throws(() => validateEnvironment({ ...base, SUPABASE_PROJECT_REF: productionRef }), /SUPABASE_PROJECT_REF.*production/i);
  });
}

test("preview without its own project settings fails without a fallback", () => {
  assert.throws(() => validateEnvironment({ APP_ENV: "preview", NEXT_PUBLIC_APP_URL: "https://preview.example.com" }), /NEXT_PUBLIC_SUPABASE_URL/);
});

test("NODE_ENV production still permits APP_ENV preview", () => {
  assert.equal(validateEnvironment({ ...preview, NODE_ENV: "production" }).appEnv, "preview");
});

test("APP_ENV is required instead of inferred from NODE_ENV", () => {
  assert.throws(() => validateEnvironment({ ...local, APP_ENV: "", NODE_ENV: "production" }), /APP_ENV/);
});

test("local cannot use another project's non-loopback database", () => {
  assert.throws(() => validateEnvironment({ ...local, DATABASE_URL: "postgresql://postgres:secret@database.example.com/postgres" }), /loopback/i);
});

test("preview API and database must identify the same separate project", () => {
  assert.throws(() => validateEnvironment({ ...preview, DATABASE_URL: "postgresql://postgres:secret@db.otherpreviewproject.supabase.co/postgres" }), /same project/i);
});

test("production requires the planned app host and designated project", () => {
  const production = { ...preview, APP_ENV: "production", NEXT_PUBLIC_APP_URL: "https://letsgoja.app", NEXT_PUBLIC_SUPABASE_URL: `https://${productionRef}.supabase.co`, DATABASE_URL: `postgresql://postgres.${productionRef}:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres` };
  assert.equal(validateEnvironment(production).appEnv, "production");
  assert.throws(() => validateEnvironment({ ...production, NEXT_PUBLIC_APP_URL: "https://other.example.com" }), /letsgoja.app/);
  assert.throws(() => validateEnvironment({ ...production, NEXT_PUBLIC_SUPABASE_URL: preview.NEXT_PUBLIC_SUPABASE_URL }), /production/i);
  assert.throws(() => validateEnvironment({ ...production, LINE_MODE: "mock" }), /LINE_MODE/);
});

test("public Supabase config rejects a secret key", () => {
  assert.throws(() => validateEnvironment({ ...local, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_do-not-expose" }), /publishable/i);
});

test("preview rejects a legacy public JWT belonging to the production project", () => {
  const payload = Buffer.from(JSON.stringify({ role: "anon", ref: productionRef })).toString("base64url");
  assert.throws(() => validateEnvironment({ ...preview, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: `eyJhbGciOiJIUzI1NiJ9.${payload}.example` }), /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
});

test("validation errors never include database credentials", () => {
  assert.throws(() => validateEnvironment({ ...local, DATABASE_URL: `postgresql://postgres:never-log-me@db.${productionRef}.supabase.co/postgres` }), (error) => {
    assert.ok(error instanceof Error);
    assert.doesNotMatch(error.message, /never-log-me/);
    return true;
  });
});

test("local loads only workspace .env.local and preserves explicit shell values", () => {
  const root = mkdtempSync(join(tmpdir(), "letsgoja-env-"));
  try {
    writeFileSync(join(root, ".env.local"), "APP_ENV=local\nNEXT_PUBLIC_APP_URL=http://localhost:3001\nSESSION_SECRET=workspace-local-secret\n");
    writeFileSync(join(root, ".env.production"), "NEXT_PUBLIC_SUPABASE_URL=https://production-must-not-load.supabase.co\n");
    const values: Record<string, string> = { NEXT_PUBLIC_APP_URL: "http://localhost:3002" };
    loadSelectedEnvironment(values, root);
    assert.equal(values.APP_ENV, "local");
    assert.equal(values.NEXT_PUBLIC_APP_URL, "http://localhost:3002");
    assert.equal(values.SESSION_SECRET, "workspace-local-secret");
    assert.equal(values.NEXT_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(values.__NEXT_PROCESSED_ENV, "true");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("explicit preview never reads the local file even when its settings are missing", () => {
  const root = mkdtempSync(join(tmpdir(), "letsgoja-env-"));
  try {
    writeFileSync(join(root, ".env.local"), "APP_ENV=local\nDATABASE_URL=postgresql://local-only\nSESSION_SECRET=local-only\n");
    const values: Record<string, string> = { APP_ENV: "preview" };
    loadSelectedEnvironment(values, root);
    assert.equal(values.APP_ENV, "preview");
    assert.equal(values.DATABASE_URL, undefined);
    assert.equal(values.SESSION_SECRET, undefined);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("real LINE requires a provider as well as channel and LIFF identifiers", () => {
  assert.throws(() => validateEnvironment({ ...local, LINE_MODE: "real", LINE_LIFF_ID: "test-liff", LINE_LOGIN_CHANNEL_ID: "test-channel" }), /LINE_PROVIDER_ID/);
});

test("preview rejects LINE mock even if NODE_ENV is development", () => {
  assert.throws(() => validateEnvironment({ ...preview, NODE_ENV: "development", LINE_MODE: "mock" }), /LINE_MODE/);
});

test("Next build keeps an explicit preview environment without local fallback", async () => {
  const prepared = await prepareNextEnvironment("build", { ...preview, NODE_ENV: "production" });
  assert.equal(prepared.values.APP_ENV, "preview");
  assert.equal(prepared.values.NEXT_PUBLIC_SUPABASE_URL, "https://independentpreviewref.supabase.co");
  await assert.rejects(prepareNextEnvironment("build", { APP_ENV: "preview" }), /NEXT_PUBLIC_APP_URL/);
});

test("Next local launcher skips an occupied port and sets its actual app URL", async () => {
  const occupied = createServer();
  await new Promise<void>((resolve, reject) => {
    occupied.once("error", reject);
    occupied.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = occupied.address();
    assert.ok(address && typeof address !== "string");
    const prepared = await prepareNextEnvironment("dev", { ...local, PORT: String(address.port) });
    assert.ok(prepared.port && prepared.port > address.port);
    assert.equal(prepared.values.NEXT_PUBLIC_APP_URL, `http://localhost:${prepared.port}`);
  } finally {
    await new Promise<void>((resolve) => occupied.close(() => resolve()));
  }
});
