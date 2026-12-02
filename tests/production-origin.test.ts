import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnvironment } from '../lib/env-schema.mjs';
import { canonicalPageUrl } from '../lib/app-origins.mjs';

const canonicalOrigin = 'https://letsgoja.app';
const oldWorkerOrigin = 'https://letsgoja.helloworld-go-official.workers.dev';
const production = {
  APP_ENV: 'production', NEXT_PUBLIC_APP_URL: canonicalOrigin,
  NEXT_PUBLIC_SUPABASE_URL: 'https://nsuftclahdomrlhfkmmg.supabase.co',
  DATABASE_URL: 'postgresql://postgres.nsuftclahdomrlhfkmmg:example@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres',
  SUPABASE_PROJECT_REF: 'nsuftclahdomrlhfkmmg',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
  SESSION_SECRET: 'test-only-secret-with-at-least-32-characters',
  LINE_MODE: 'disabled', PAYMENTS_MODE: 'simulated',
};
const preview = {
  ...production, APP_ENV: 'preview',
  NEXT_PUBLIC_APP_URL: 'https://preview.letsgoja.example',
  NEXT_PUBLIC_SUPABASE_URL: 'https://independentpreviewref.supabase.co',
  DATABASE_URL: 'postgresql://postgres:example@db.independentpreviewref.supabase.co:5432/postgres',
  SUPABASE_PROJECT_REF: 'independentpreviewref',
};

test('production uses the registered LetsGoJa domain', () => {
  assert.equal(validateEnvironment(production).appUrl, canonicalOrigin);
});

for (const origin of [
  oldWorkerOrigin,
  'https://letsgoja.com',
  'https://letsgoja.app:8443',
  'https://letsgoja.app.example',
  'https://another.helloworld-go-official.workers.dev',
  'https://letsgoja.other-account.workers.dev',
  'https://letsgoja.helloworld-go-official.workers.dev.evil.example',
  'https://letsgoja.helloworld-go-official.workers.dev:8443',
]) {
  test(`production rejects unapproved app origin ${origin}`, () => {
    assert.throws(() => validateEnvironment({ ...production, NEXT_PUBLIC_APP_URL: origin }), /NEXT_PUBLIC_APP_URL/);
  });
}

for (const origin of [canonicalOrigin, 'https://letsgoja.app.', oldWorkerOrigin, 'https://letsgoja.com']) {
  test(`preview with its own database rejects production app origin ${origin}`, () => {
    assert.throws(() => validateEnvironment({ ...preview, NEXT_PUBLIC_APP_URL: origin }), /NEXT_PUBLIC_APP_URL.*preview/i);
  });
}

test('the canonical production origin requires the designated production database', () => {
  assert.throws(() => validateEnvironment({ ...production, DATABASE_URL: preview.DATABASE_URL }), /designated production Supabase project/);
});

test('legacy page bookmarks open on the canonical host with their path, query and fragment', () => {
  assert.equal(canonicalPageUrl(oldWorkerOrigin + '/hotels/example?q=sea#offers'), canonicalOrigin + '/hotels/example?q=sea#offers');
  assert.equal(canonicalPageUrl(oldWorkerOrigin + '//untrusted.example/page'), canonicalOrigin + '//untrusted.example/page');
});

test('canonical navigation leaves API calls, static resources and other hosts alone', () => {
  for (const href of [oldWorkerOrigin + '/api/auth', oldWorkerOrigin + '/_next/static/app.js', canonicalOrigin + '/login', preview.NEXT_PUBLIC_APP_URL, 'http://localhost:3001']) {
    assert.equal(canonicalPageUrl(href), null);
  }
});
