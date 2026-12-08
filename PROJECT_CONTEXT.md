# PROJECT_CONTEXT.md — LetsGoJa

## 1. Architecture & Stack (Verified)
- **Frontend & API**: Next.js `16.4.6` (App Router, `app/[[...path]]/page.tsx` client-rendered SPA shell via `next/dynamic` `ssr: false` to avoid Cloudflare Worker CPU limits) + React `19.3.1` + TypeScript `5.9.3`.
- **Runtime & Hosting**: Cloudflare Workers via `@opennextjs/cloudflare` (`1.20.19`) and `wrangler` (`4.170.0`), custom scheduled handler in `custom-worker.ts` (daily 02:00 UTC seller expiry/low-stock notices), production domain `https://letsgoja.app` (`Worker: letsgoja`).
- **Database**: Supabase PostgreSQL 17 (`local` ports `55421`/`55422`; `production` ref `nsuftclahdomrlhfkmmg` via Cloudflare Hyperdrive binding `LETSGOJA_DB` with `verify-full` TLS and query cache disabled).
- **Storage**: Cloudflare R2 binding `REVIEW_PHOTOS` (`letsgoja-review-photos`) for review images and private documents by default; optional private Supabase Storage bucket `seller-voucher-documents` (`VOUCHER_DOCUMENT_STORAGE=supabase`).
- **OCR**: Client-side `tesseract.js` (`eng` + `tha`) for importing voucher text from images in browser without uploading raw OCR text.

## 2. Business Logic & Roles (Verified)
- **Current Flow**: `Buyer → Admin → Single approved Agency` (future expansion: `hotel` direct sellers; DB schema already allows `stores.type in ('blogger','hotel','agency')`).
- **Authentication & Security**: Custom `users` + `sessions` tables (`scrypt` password hashing, 7-day HttpOnly cookie `letsgoja_session`, login rate limit 15 attempts / 15 min, exact `Origin` + `x-csrf-token` checks). All 23+ `public` tables have RLS enabled and privileges revoked from `public`, `anon`, and `authenticated`.
- **Buyer Catalog**: Displays hotel photos, room types, room photos (`reviewPhotos[0]` with hotel photo fallback), prices, direct-rate comparison (only when all stay terms match), and live stock. Partner names, IDs, sources, and `stores` records are stripped from public and buyer snapshots/orders.
- **Partner Center (`/merchant`)**: Restricted in UI and all write/upload endpoints (`store.save`, `offer.*`, `/api/voucher-files`, `/api/review-photos`) to users owning an approved `agency` store. Public buyers cannot self-register a store.
- **Inventory & E-Voucher No. Allocation**:
  - Uploading real voucher files (`PDF` ≤ 10 MB; `JPG/PNG/WebP` ≤ 20 MB) requires a distinct printed `No.` per file, encrypted at rest with AES-256-GCM (`VOUCHER_SERIAL_ENCRYPTION_KEY`, AAD = `unit.id`) and indexed for uniqueness/search via HMAC-SHA256 (`private_serial_hash`).
  - Admin verifies each voucher file (`offer.verifyItem`) before approving an offer (`offer.review`).
  - **Manual Allocation (`orders.allocation_mode = 'manual'`)**: New digital real-voucher orders reserve quantity for 15 minutes without pre-binding specific `voucher_units`. After payment confirmation, **Admin** selects the exact E-Voucher `No.` items (`/api/orders/[orderId]/eligible-vouchers` → `order.send` with `unitIds`), locking units `FOR UPDATE` to prevent duplicate assignment. Case resends reuse the order's originally assigned `No.` units.
  - **Legacy Allocation (`orders.allocation_mode = 'legacy'`)**: Preserved for existing/demo simulated code orders and paper vouchers with carrier/tracking + optional 20 MB shipment proof image.
- **Payments & Ledger**:
  - `simulated`: Demo payment hold → fee + net payout recorded in `ledger` only upon buyer `order.receive` (default `settings.fee_bps` = 1000 = 10% in DB migration; fallback 200 in code). Refunds mark units `quarantined`.
  - `bank_transfer`: Used in production for real voucher batches (Kasikornbank slip upload → `payment_review` → admin `bank_transfer.review` approve/reject).
  - `opn_test`: Local sandbox PromptPay QR via Opn test keys only (`APP_ENV=local`).

## 3. Feature Status
- **Completed**: Buyer hidden-seller catalog & room photos, Partner Center agency-only lock, mandatory encrypted E-Voucher `No.` per uploaded file, manual admin `No.` dispatch & resend protection, admin voucher stock search & delivery history (`/api/admin/voucher-stock`), bank-transfer slip verification workflow, unit/integration/build verification.
- **Incomplete / Blocked by External Config**:
  - Automated live payment gateway & automated seller bank payout/settlement.
  - `preview` environment (awaiting separate preview URL, Supabase project, and Hyperdrive).
  - Production `LINE_MODE=real` (currently `disabled`; needs live LINE Provider/Channel/LIFF IDs and mobile QA) and external LINE/email push notifications.

## 4. Production Verification (2026-12-08)
- **Verified Live**: Production Supabase (`nsuftclahdomrlhfkmmg`) has all 9 migrations applied through `202612070001_manual_voucher_allocation.sql`, approved agency partner `Kamon` (`type = 'agency'`, `status = 'approved'`), Cloudflare Worker `letsgoja` runtime secrets (`DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SESSION_SECRET`, `VOUCHER_SERIAL_ENCRYPTION_KEY`), and deployed Worker version `664102d9-4684-41ce-a477-c817c647b04c` on `https://letsgoja.app` (10/10 page smoke checks passed, zero seller identity leakage).
