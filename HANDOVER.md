# HANDOVER.md — LetsGoJa

## 1. Completed & Released (2026-12-08)
1. **Buyer Privacy & Endpoint Audit**:
   - Stripped partner identity (`storeId`, `storeName`, `reviewOwner`, `source`, `reason`, `sellerCount`, `stores`) from public offers, `/api/pricing`, and buyer order views (`lib/marketplace.ts`, `components/catalog.tsx`, `components/ui.tsx`).
   - Restricted `/api/review-photos` (`POST`), `/api/voucher-files` (`POST`/`PUT`/`GET`), `store.save`, `store.review` approval, and `offer.*` mutations to approved `agency` stores (or `admin`).
2. **Buyer Hotel & Room Catalog**:
   - Added room thumbnails (`.room-thumb` using `reviewPhotos[0]` with hotel photo fallback), room type counts, prices, and live stock across desktop and mobile (`components/catalog.tsx`, `app/globals.css`).
3. **Partner Center Restriction**:
   - Locked `/merchant` UI and partner type selector to admin-approved `agency` partners (`components/merchant.tsx`, `components/marketplace.tsx`). Verified production agency `Kamon` (`type = 'agency'`, `status = 'approved'`).
4. **Exact E-Voucher No. Registration & Admin Fulfillment**:
   - Required one distinct printed `No.` per uploaded voucher file, encrypted with AES-256-GCM + HMAC fingerprint (`lib/voucher-serial.ts`, `components/merchant.tsx`).
   - Applied migration `supabase/migrations/202612070001_manual_voucher_allocation.sql` (`orders.allocation_mode` `'legacy' | 'manual'`) on both Local and Production (`scripts/apply-manual-allocation-production.ts`).
   - Added `GET /api/orders/[orderId]/eligible-vouchers` and `AdminVoucherDispatch` UI with `No.` search filter in `/admin` and `/orders/[orderId]` (`components/transactions.tsx`), row-locked `order.send` assignment preventing duplicate allocation, committed-stock guards in `offer.save`, and resend preservation of previously assigned `No.` units.
5. **Admin Stock Search & Delivery History**:
   - Implemented `lib/admin-stock.ts`, `GET /api/admin/voucher-stock` (`?view=deliveries`, `?no=`, `?q=`, `?status=`), and `components/admin-stock.tsx` wired into `/admin` tabs (`คลังวอยเชอร์` and `ประวัติส่งมอบ`).
6. **Verification & Production Deployment**:
   - Passed `npm run env:check`, `npm run typecheck`, `npm test` (126/126), `npm run test:integration` (17/17), `npm run test:e2e` (5/5 Playwright tests), `npm run build`, and `npm run cf:build`.
   - Provisioned `VOUCHER_SERIAL_ENCRYPTION_KEY` on Cloudflare Worker `letsgoja` runtime secrets (and local `.env.production` / `.dev.vars.production` with `0600` permissions — back up `.env.production` offline before issuing real vouchers).
   - Deployed Cloudflare Worker `letsgoja` version `664102d9-4684-41ce-a477-c817c647b04c` to `https://letsgoja.app` and verified 10/10 page/asset/RSC checks plus live `/api/state`, `/api/pricing`, and `/api/admin/voucher-stock` guards.

## 2. Next Roadmap Items (Future Phases)
1. **Key Backup Reminder**: Back up `VOUCHER_SERIAL_ENCRYPTION_KEY` from `.env.production` in your secure password manager so encrypted voucher `No.` records remain recoverable permanently.
2. **Phase 2 Direct Hotel Sellers**: Enable `stores.type = 'hotel'` in Partner Center (`store.save` / `store.review` / `/merchant` guards) when opening direct hotel onboarding.
3. **Preview Environment**: Provision separate Preview URL, Supabase project, and Hyperdrive config (`wrangler.jsonc` `env.preview`).
4. **Live Payments & LINE Channels**: Connect live payment gateway + real LINE Login/LIFF/Messaging credentials once provider accounts are approved.
