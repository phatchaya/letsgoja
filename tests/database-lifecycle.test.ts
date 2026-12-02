import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import pg from 'pg';

// A Worker socket belongs to the invocation which first used it. Model that
// restriction at the external pg boundary without opening a real database.
const request = new AsyncLocalStorage<string>();
const openPools = new Set<RequestBoundPool>();
const committed: number[] = [];
let failConnection = false;
class RequestBoundPool extends EventEmitter {
  owner?: string;
  closed = false;
  leased = false;
  pending: number[] | null = null;
  async connect() {
    this.open();
    if (failConnection) throw new Error('connection failed');
    this.leased = true;
    return { query: this.query.bind(this), release: () => { this.leased = false; } };
  }
  open() {
    if (this.closed) throw new Error('connection already closed');
    const current = request.getStore();
    assert.ok(current, 'database I/O must start inside a request');
    if (this.owner && this.owner !== current) throw new Error('Cannot perform I/O on behalf of a different request');
    this.owner = current;
    openPools.add(this);
  }
  async query(text: string, values: number[] = []) {
    this.open();
    if (text === 'begin') this.pending = [];
    else if (text === 'commit') { committed.push(...this.pending!); this.pending = null; }
    else if (text === 'rollback') this.pending = null;
    else if (text === 'insert value') this.pending!.push(values[0]);
    else if (text === 'select fail') throw new Error('query failed');
    return { rows: [{ request: this.owner }], rowCount: 1, command: 'SELECT', oid: 0, fields: [] };
  }
  async end() {
    assert.equal(this.leased, false, 'release transaction clients before closing their pool');
    this.closed = true;
    openPools.delete(this);
  }
}

Object.assign(process.env, {
  APP_ENV: 'preview', NEXT_PUBLIC_APP_URL: 'https://preview.letsgoja.example',
  NEXT_PUBLIC_SUPABASE_URL: 'https://testpreview123.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
  DATABASE_URL: 'postgresql://postgres:example@db.testpreview123.supabase.co:5432/postgres',
  SUPABASE_PROJECT_REF: 'testpreview123',
  SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
  LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
});
mock.method(pg, 'Pool', function () { return new RequestBoundPool(); } as unknown as typeof pg.Pool);
const { query, tx, pool } = await import('../lib/db');
after(async () => { await pool.end(); mock.restoreAll(); });

test('cloud queries in subsequent Worker invocations never reuse an earlier request socket', async () => {
  const first = await request.run('first', () => query('select request'));
  const second = await request.run('second', () => query('select request'));
  assert.equal(first.rows[0].request, 'first');
  assert.equal(second.rows[0].request, 'second');
  assert.equal(openPools.size, 0, 'completed queries must close their request sockets');
});

test('cloud transactions commit every statement on one request connection and close it', async () => {
  committed.length = 0;
  const result = await request.run('commit', () => tx(async client => {
    await client.query('insert value', [17]);
    await client.query('insert value', [23]);
    return 'saved';
  }));
  assert.equal(result, 'saved');
  assert.deepEqual(committed, [17, 23]);
  assert.equal(openPools.size, 0);
});

test('failed cloud transactions roll back writes and close their connection', async () => {
  committed.length = 0;
  await assert.rejects(request.run('rollback', () => tx(async client => {
    await client.query('insert value', [99]);
    throw new Error('abort transaction');
  })), /abort transaction/);
  assert.deepEqual(committed, []);
  assert.equal(openPools.size, 0);
});

test('cloud query and connection failures close resources before propagating errors', async () => {
  await assert.rejects(request.run('query error', () => query('select fail')), /query failed/);
  assert.equal(openPools.size, 0);
  failConnection = true;
  try {
    await assert.rejects(request.run('connection error', () => tx(async () => undefined)), /connection failed/);
    assert.equal(openPools.size, 0);
  } finally { failConnection = false; }
});
