<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## LetsGoJa Project Rules

- **Business Model**: Buyer → Admin → Single approved Agency (`stores.type = 'agency'` and `stores.status = 'approved'`). Planned future expansion: Hotels as direct sellers.
- **Buyer Privacy**: Never expose partner/seller identity (`storeId`, `storeName`, `reviewOwner`, `source`, `stores` list) in buyer UI or public/buyer API responses.
- **Money & Time**: Store and compute all monetary amounts in integer satang (`1 THB = 100 satang`). Evaluate voucher expiry dates in `Asia/Bangkok`.
- **Database & RLS**: PostgreSQL 17 (Supabase) accessed server-side only (`pg` / Cloudflare Hyperdrive `LETSGOJA_DB`). Every `public` table must enable RLS and revoke access from `public`, `anon`, and `authenticated`. Never use Supabase Auth; use app `scrypt` passwords, HttpOnly session cookies, exact `Origin` check, and timing-safe CSRF tokens.
- **Environment Isolation**: `APP_ENV` (`local` | `preview` | `production`) is strictly validated by `lib/env-schema.mjs`. `db:migrate` and `db:seed` run on `APP_ENV=local` only; integration tests reset only local `letsgoja_test` on port `55422`.
- **Secrets & Safety**: Never read, print, commit, or bundle secrets (`.env.local`, `.env.production`, `.dev.vars*`, `.wrangler/production-test-accounts.json`, `SESSION_SECRET`, `DATABASE_URL`, `VOUCHER_SERIAL_ENCRYPTION_KEY`). Do not run cloud migrations, `git push`, or `wrangler deploy` without explicit owner approval.
