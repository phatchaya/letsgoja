import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test, { after, mock } from 'node:test';
import pg from 'pg';
import type { User } from '../lib/types';

Object.assign(process.env, {
  APP_ENV: 'preview', NEXT_PUBLIC_APP_URL: 'https://preview.letsgoja.example',
  NEXT_PUBLIC_SUPABASE_URL: 'https://testpreview123.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
  DATABASE_URL: 'postgresql://postgres:example@db.testpreview123.supabase.co:5432/postgres',
  SUPABASE_PROJECT_REF: 'testpreview123',
  SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
  LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
});

let opened = 0;
let closed = 0;
class CountingPool extends EventEmitter {
  constructor() { super(); opened++; }
  async connect() { return { query: this.query.bind(this), release() {} }; }
  async query(statement: string) {
    const rows = statement.includes('::bigint paid') ? [{ paid: '0' }] : [];
    return { rows, rowCount: rows.length };
  }
  async end() { closed++; }
}
mock.method(pg, 'Pool', function () { return new CountingPool(); } as unknown as typeof pg.Pool);
after(() => mock.restoreAll());
const { snapshot } = await import('../lib/marketplace');

for (const role of [null, 'buyer', 'admin'] as const) {
  test(`one ${role ?? 'anonymous'} snapshot opens and closes one database connection pool`, async () => {
    opened = closed = 0;
    const user: User | null = role ? {
      id: 'snapshot-user', role, name: 'Test', email: 'test@letsgoja.test',
      phone: '', address: '', avatar: '',
    } : null;
    const state = await snapshot(user);
    assert.equal(opened, 1);
    assert.equal(closed, 1);
    assert.equal(Boolean(state.admin), role === 'admin');
  });
}
