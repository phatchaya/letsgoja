import test, { after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import pg from 'pg';

class BackgroundErrorPool extends EventEmitter {
  ending = false;
  async query(text: string) {
    if (text === 'select fail') throw activeError;
    return { rows: [{ value: 42 }] };
  }
  async end() { this.ending = true; }
}
const activeError = Object.assign(new Error('active query failed'), { code: '42P01' });
let currentPool: BackgroundErrorPool;
const logs: unknown[][] = [];
mock.method(pg, 'Pool', function () { currentPool = new BackgroundErrorPool(); return currentPool; } as unknown as typeof pg.Pool);
mock.method(console, 'error', (...values: unknown[]) => { logs.push(values); });
const { query, pool } = await import('../lib/db');
afterEach(async () => { await pool.end(); logs.length = 0; });
after(() => { mock.restoreAll(); });

function setup(appEnv: 'production' | 'local' = 'production') {
  Object.assign(process.env, {
    APP_ENV: appEnv,
    NEXT_PUBLIC_APP_URL: appEnv === 'local' ? 'http://localhost:3001' : 'https://letsgoja.com',
    NEXT_PUBLIC_SUPABASE_URL: appEnv === 'local' ? 'http://127.0.0.1:55421' : 'https://nsuftclahdomrlhfkmmg.supabase.co',
    DATABASE_URL: appEnv === 'local' ? 'postgresql://postgres:example@127.0.0.1:55422/postgres' : 'postgresql://postgres.nsuftclahdomrlhfkmmg:example@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres',
    SUPABASE_PROJECT_REF: appEnv === 'local' ? 'letsgoja' : 'nsuftclahdomrlhfkmmg',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
    SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
    LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
  });
}
function idleError() {
  return Object.assign(new Error('database transport includes private diagnostics'), {
    code: 'ECONNRESET', client: { password: 'private-client-password', connectionString: 'postgresql://private-credential' },
  });
}

test('a closed-socket idle error delivered after owned pool teardown does not become an unhandled rejection', async () => {
  setup();
  const result = await query('select 42');
  assert.equal(result.rows[0].value, 42);
  assert.equal(currentPool.ending, true);
  // pg-cloudflare's socket read promise can reject after pool.end() resolves.
  await assert.doesNotReject(Promise.resolve().then(() => {
    currentPool.emit('error', new TypeError('This socket has been closed.'));
  }));
  assert.deepEqual(logs, []);
});

test('unexpected idle errors after teardown are handled and log only safe diagnostics', async () => {
  setup();
  await query('select 42');
  assert.doesNotThrow(() => { currentPool.emit('error', idleError()); });
  assert.deepEqual(logs, [['LetsGoJa database pool background error:', 'ECONNRESET']]);
});

test('a closed-socket error before local pool teardown remains visible', async () => {
  setup('local');
  await query('select 42');
  assert.equal(currentPool.ending, false);
  assert.doesNotThrow(() => { currentPool.emit('error', new TypeError('This socket has been closed.')); });
  assert.deepEqual(logs, [['LetsGoJa database pool background error:', 'TypeError']]);
});

test('unsafe idle diagnostic fields never expose messages or attached pool clients', async () => {
  setup('local');
  await query('select 42');
  const error = Object.assign(idleError(), { code: 'postgresql://private-credential', name: 'private-client-password' });
  assert.doesNotThrow(() => { currentPool.emit('error', error); });
  assert.deepEqual(logs, [['LetsGoJa database pool background error:', 'Error']]);
});

test('active query failures still reject with the original error', async () => {
  setup();
  await assert.rejects(query('select fail'), error => error === activeError);
  assert.deepEqual(logs, []);
});
