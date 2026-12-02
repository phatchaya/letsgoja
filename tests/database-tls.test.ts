import test, { after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { ConnectionOptions } from 'node:tls';
import pg from 'pg';

// Exercise the options as interpreted by the installed pg driver. Its URL parser
// can replace the ssl object, so checking only our input object misses the bug.
let effectiveSsl: boolean | ConnectionOptions;
mock.method(pg, 'Pool', function (options: pg.PoolConfig) {
  const client = new pg.Client(options);
  effectiveSsl = client.ssl as unknown as boolean | ConnectionOptions;
  return Object.assign(new EventEmitter(), { query: async () => ({ rows: [] }), end: async () => undefined });
} as unknown as typeof pg.Pool);
const { query, pool } = await import('../lib/db');
afterEach(async () => { await pool.end(); });
after(() => { mock.restoreAll(); });

const project = 'nsuftclahdomrlhfkmmg';
const hostname = 'aws-0-ap-northeast-1.pooler.supabase.com';
function productionEnvironment(sslmode?: string) {
  Object.assign(process.env, {
    APP_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://letsgoja.app',
    NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    DATABASE_URL: `postgresql://postgres.${project}:example@${hostname}:6543/postgres${sslmode ? `?sslmode=${sslmode}` : ''}`,
    SUPABASE_PROJECT_REF: project,
    SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
    LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
  });
}

for (const mode of [undefined, 'verify-full', 'verify-ca', 'require', 'no-verify', 'disable']) {
  test(`hosted PostgreSQL verifies Supabase CA and hostname with URL sslmode=${mode ?? 'unset'}`, async () => {
    productionEnvironment(mode);
    await query('select 1');
    assert.ok(effectiveSsl && typeof effectiveSsl === 'object', 'hosted PostgreSQL requires explicit verified TLS');
    assert.equal(effectiveSsl.rejectUnauthorized, true);
    assert.equal(effectiveSsl.servername, hostname);
    assert.equal(effectiveSsl.checkServerIdentity, undefined, 'retain the driver TLS hostname verification');
    assert.equal(typeof effectiveSsl.ca, 'string', 'load the public Supabase root CA');
    const certificate = new X509Certificate(effectiveSsl.ca as string);
    assert.equal(certificate.ca, true);
    assert.ok(Date.parse(certificate.validTo) > Date.now(), 'the trusted root CA must be current');
  });
}

test('local PostgreSQL keeps TLS disabled even when PGSSLMODE requests it', async () => {
  const previousSslMode = process.env.PGSSLMODE;
  Object.assign(process.env, {
    APP_ENV: 'local', NEXT_PUBLIC_APP_URL: 'http://localhost:3001',
    NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55421',
    DATABASE_URL: 'postgresql://postgres:example@127.0.0.1:55422/postgres',
    SUPABASE_PROJECT_REF: 'letsgoja', PGSSLMODE: 'require',
  });
  try {
    await query('select 1');
    assert.equal(effectiveSsl, false);
  } finally {
    if (previousSslMode === undefined) delete process.env.PGSSLMODE;
    else process.env.PGSSLMODE = previousSslMode;
  }
});
