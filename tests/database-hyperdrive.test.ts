import test, { after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import pg from 'pg';

const contextSymbol = Symbol.for('__cloudflare-context__');
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const originalContext = Object.getOwnPropertyDescriptor(globalThis, contextSymbol);
let context: { env: Record<string, unknown> } | undefined;
let contextReads = 0;
let receivedOptions: pg.PoolConfig | undefined;
Object.defineProperty(globalThis, contextSymbol, { configurable: true, get() { contextReads++; return context; } });
mock.method(pg, 'Pool', function (options: pg.PoolConfig) {
  receivedOptions = options;
  return Object.assign(new EventEmitter(), {
    query: async () => ({ rows: [{ host: new URL(options.connectionString!).hostname }] }),
    end: async () => undefined,
  });
} as unknown as typeof pg.Pool);
const { query, pool } = await import('../lib/db');
afterEach(async () => { await pool.end(); });
after(() => {
  mock.restoreAll();
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else Reflect.deleteProperty(globalThis, 'navigator');
  if (originalContext) Object.defineProperty(globalThis, contextSymbol, originalContext);
  else Reflect.deleteProperty(globalThis, contextSymbol);
});

const directHost = 'aws-0-ap-northeast-1.pooler.supabase.com';
const hyperdriveUrl = 'postgresql://hyperdrive:example@hyperdrive.local:5432/postgres';
function setup(runtime: 'worker' | 'node', binding?: unknown) {
  Object.assign(process.env, {
    APP_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://letsgoja.helloworld-go-official.workers.dev',
    NEXT_PUBLIC_SUPABASE_URL: 'https://nsuftclahdomrlhfkmmg.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    DATABASE_URL: `postgresql://postgres.nsuftclahdomrlhfkmmg:example@${directHost}:6543/postgres`,
    SUPABASE_PROJECT_REF: 'nsuftclahdomrlhfkmmg',
    SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
    LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: runtime === 'worker' ? 'Cloudflare-Workers' : 'Node.js/24' } });
  context = { env: binding === undefined ? {} : { LETSGOJA_DB: binding } };
  contextReads = 0;
  receivedOptions = undefined;
}

test('Worker queries use only the request Hyperdrive binding without origin TLS overrides', async () => {
  setup('worker', { connectionString: hyperdriveUrl });
  const result = await query('select 1');
  assert.equal(result.rows[0].host, 'hyperdrive.local');
  assert.equal(receivedOptions!.connectionString, hyperdriveUrl);
  assert.equal(receivedOptions!.ssl, undefined, 'Hyperdrive owns the internal transport and verified origin TLS');
  assert.ok(contextReads > 0);
});

test('Node queries retain verified direct TLS and never inspect Worker bindings', async () => {
  setup('node', { connectionString: hyperdriveUrl });
  const result = await query('select 1');
  assert.equal(result.rows[0].host, directHost);
  assert.equal((receivedOptions!.ssl as { rejectUnauthorized?: boolean }).rejectUnauthorized, true);
  assert.equal(contextReads, 0);
});

for (const binding of [undefined, {}, { connectionString: '' }]) {
  test(`Worker queries fail closed with a missing or unusable Hyperdrive binding ${JSON.stringify(binding)}`, async () => {
    setup('worker', binding);
    await assert.rejects(query('select 1'), /LETSGOJA_DB.*required/i);
    assert.equal(receivedOptions, undefined, 'never connect directly as a fallback');
  });
}

test('Worker environment project validation runs before reading the Hyperdrive capability', async () => {
  setup('worker', { connectionString: hyperdriveUrl });
  process.env.DATABASE_URL = 'postgresql://postgres:example@db.otherproject.supabase.co:5432/postgres';
  await assert.rejects(query('select 1'), /designated production Supabase project/);
  assert.equal(contextReads, 0);
  assert.equal(receivedOptions, undefined);
});
