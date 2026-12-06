# Seller Voucher Management

[ผลตรวจและแผนก่อนแก้](seller-voucher-audit.md)

## การตั้งค่าและทดสอบในเครื่อง

1. ใช้ `.env.local` ของ LetsGoJa เท่านั้น ตรวจว่า PostgreSQL อยู่ที่ loopback พอร์ต 55422 แล้วรัน `npm run db:migrate` และ `npm run db:seed` หากต้องการบัญชี DEMO ในเครื่อง
2. สำหรับไฟล์จริงใช้ Supabase Local ที่เปิด Storage ตาม `supabase/config.toml` หากรันอยู่ด้วยค่าเดิม ให้หยุดและเริ่มใหม่ด้วยสคริปต์ของโปรเจกต์ที่เก็บ data volume แล้วใช้ migration 004 ตั้ง `VOUCHER_DOCUMENT_STORAGE=supabase` และ `SUPABASE_STORAGE_SERVER_KEY` ฝั่งเซิร์ฟเวอร์ด้วยค่า service role ของโปรเจกต์ Local โดยเก็บในไฟล์ env ที่ Git ข้าม ถ้าใช้ Wrangler Local ที่มี `REVIEW_PHOTOS` ให้ใช้ R2 ได้ตามเดิม
3. รัน `npm run dev` แล้วเปิด URL ที่คำสั่งแสดง เข้า `/merchant` เพื่อสร้างและกลับมาแก้ฉบับร่าง กรอก 4 ขั้น แนบไฟล์หนึ่งไฟล์ต่อใบ และยืนยันสิทธิ์ขายต่อ
4. เข้า `/admin` ด้วยบัญชี DEMO แอดมิน เปิดไฟล์และยืนยันทีละใบก่อนอนุมัติ จากนั้นใช้ผู้ซื้ออีกบัญชีตรวจประกาศและทดลองชำระ ใน Local โหมด Auto ส่งเฉพาะไฟล์ที่จัดสรรและตรวจแล้ว ส่วน Manual ให้ผู้ขายกดยืนยันส่ง
5. รัน `npm run typecheck`, `npm test`, `npm run test:integration`, `npm run test:e2e` และ `npm run build` ตามขอบเขตที่ต้องตรวจ โปรเจกต์ไม่มีคำสั่ง lint แยก ชุด integration ใช้ฐานทดสอบ `letsgoja_test` เท่านั้น สำหรับ Browser ที่อัปโหลดจริง ให้ตั้ง `LETSGOJA_TEST_PRIVATE_STORAGE=1` ในคำสั่งทดสอบหลังเปิด private Storage และตั้ง URL ด้วย `PLAYWRIGHT_BASE_URL` หากใช้พอร์ตอื่น

## Migration และสิทธิ์

Migration `202612050002_seller_vouchers.sql` ต่อจาก `offers`, `voucher_units`, `stores`, `settings` และ `notifications` เดิม เพิ่ม constraint, FK, index และข้อมูลตรวจรายใบ Migration `202612050003_shipping_status.sql` เพิ่มสถานะพัสดุและหลักฐานแบบข้อความใน deliveries ตารางเดิมยังใช้ RLS และ revoke สิทธิ์ anon/authenticated เหมือนเดิม Migration `202612050004_private_voucher_bucket.sql` สร้าง bucket `seller-voucher-documents` แบบ private เมื่อมี Storage schema และเพิ่ม restrictive policy ปิดการเข้าถึงโดยตรงของ anon และ authenticated คำขอผ่าน session ของแอป ใช้ credential ฝั่งเซิร์ฟเวอร์หลังตรวจเจ้าของและสิทธิ์ Migration 005 เพิ่มชนิดการชำระและรายการ Opn แบบทดสอบพร้อม RLS/revoke, 006 เพิ่มคีย์รูปหลักฐานใน deliveries, 007 เพิ่มรหัสวอยเชอร์เข้ารหัสรายใบและดัชนีตรวจซ้ำ ทุก migration เป็นการเพิ่มข้อมูลและได้รันใน Supabase Local แล้ว

ไฟล์เก่าที่ยังใช้ R2 อ่านจากที่เดิม ไฟล์ใหม่อยู่ใน backend ที่ระบุใน token อัปโหลด ผู้ขายและแอดมินเข้าสู่เส้นทางเดิม `/api/voucher-files/[offerId]/[slot]` ผู้ซื้อเปิดไฟล์จาก `/api/orders/[orderId]/voucher-file/[slot]` ได้หลังส่งมอบใน Local เท่านั้น รูปรีวิวสาธารณะใช้ R2 เดิมและยังจำกัด 10 รูป รูปละ 20 MB

## ก่อนเผยแพร่

- ขออนุญาต Production แยกต่างหาก สำรองฐานแล้วทดสอบ migration บน Preview ที่แยกข้อมูล ใช้ขั้นตอน owner ใน [Production migration](production-migration.md) และ [Cloudflare release](cloudflare-release.md) หลัง provision bucket และ runtime secret ทดสอบสิทธิ์ดาวน์โหลดด้วยบัญชีแยกก่อนเปิดใช้
- Rollback ควรใช้ migration แบบแก้ไปข้างหน้าและรักษาตารางเดิมกับไฟล์ไว้ หากระบบเก่าต้องกลับมาชั่วคราว ให้ปิดการเขียน Seller Center แล้วตรวจข้อมูลสถานะใหม่และสต๊อกที่เพิ่งเปิดก่อนเปิดการเขียนใหม่ ห้ามลบ column หรือไฟล์ที่มีการใช้จริง
- เงินจริงและการจ่ายร้านยังไม่มี ผู้ให้บริการต้องอนุมัติบัญชี การรับ PromptPay, webhook และบัญชีรับยอดของกิจการก่อน แล้วจึงออกแบบสัญญาการคืนเงินและจ่ายร้านจริง แผ่น QR ส่วนตัวที่ผู้ใช้ส่งมาไม่ได้ผูกกับ charge ต่อออเดอร์ จึงไม่ใช้เป็น QR สำหรับ checkout และไม่สามารถยืนยันยอดอัตโนมัติจากภาพได้ ประกาศที่มีไฟล์จริงยังถูกกั้นไม่ให้ซื้อด้วยเงินจำลองใน Production
- Cron 02:00 UTC (09:00 ไทย) ใน Wrangler production config จะสร้างการแจ้งเตือนสต๊อกต่ำและใกล้หมดอายุ 90/60/30/15/7 วันด้วย dedupe key เมื่อ deploy ส่วน LINE/Email ยังไม่ส่งจริง
- คำขอเพิ่มโรงแรม/ห้องแสดงในแอดมินผ่านฉบับร่าง แอดมินจับคู่กับโรงแรมที่มีในฐานกลางและเพิ่มชื่อห้องได้ การลงทะเบียนโรงแรมใหม่ทั้งรายการยังต้องต่อเพิ่ม

## PromptPay แบบทดสอบ

ตั้ง `PAYMENTS_MODE=opn_test` เฉพาะ `APP_ENV=local` และใส่ `OPN_TEST_SECRET_KEY` ใน `.env.local` หลังเปิด PromptPay สำหรับบัญชีทดสอบของ Opn ผู้ให้บริการจะสร้าง QR แยกตามออเดอร์ด้วยยอดสตางค์จากฐานข้อมูลและเวลา QR สิ้นสุดตรงกับการจอง ผู้ซื้อกดตรวจสถานะได้ผ่าน API ของ Opn หรือรับ `charge.complete` ที่ `/api/webhooks/opn-test` โดย webhook จะดึง Event และ Charge จาก Opn ด้วย test key อีกครั้งก่อนบันทึกยอด หากจ่ายหลังหมดเวลา จะบันทึก `late` เพื่อให้ตรวจสอบ ไม่ตัดสต๊อกหรือส่งไฟล์ซ้ำ

Opn sandbox ให้ทดสอบผลสำเร็จ/ล้มเหลวใน Dashboard ของผู้ให้บริการ ไม่ใช่การโอนเงินจริง หากไม่มี Opn test key ให้คง `PAYMENTS_MODE=simulated` การทดสอบอัตโนมัติใช้ mock API จึงยังไม่ได้ตรวจผลจากบัญชี Opn จริง ไม่ตั้งค่าสภาพแวดล้อม Production เป็น test mode และไม่มีเส้นทางเปิดรับ live key

## เอกสารลับและหลักฐานขนส่ง

ผู้ขายกรอกรหัส/serial แยกตามไฟล์ที่อัปโหลดได้ รหัสถูกเข้ารหัส AES-GCM และตรวจซ้ำด้วย HMAC ใน `voucher_units`; เก็บกุญแจ `VOUCHER_SERIAL_ENCRYPTION_KEY` เฉพาะเซิร์ฟเวอร์และสำรองไว้ ผู้ซื้อเปิดได้จาก `/api/orders/[orderId]/voucher-serials` หลังส่งมอบใน Local เท่านั้น รหัสไม่อยู่ในข้อมูลประกาศสาธารณะ

ผู้ขายอัปโหลดรูปหลักฐานจัดส่งได้หลังส่งวอยเชอร์กระดาษ JPG/PNG/WebP ไม่เกิน 20 MB เก็บใน storage ส่วนตัวเดิม ผู้ซื้อ ผู้ขายเจ้าของออเดอร์ และแอดมินโหลดได้ที่ `/api/orders/[orderId]/shipment-proof` หลังตรวจสิทธิ์จาก session ไม่เผย storage key

## รายการแก้ไข

| ประเภท | ขอบเขต | ตำแหน่ง |
| --- | --- | --- |
| Skipped | Sessions, CSRF, RLS เดิม, เงินสตางค์, reservation locks, idempotent demo payments, order snapshot, ledger และการกักใบที่คืนเงิน | `lib/auth.ts`, `lib/http.ts`, `lib/pricing.ts`, `202612020001_marketplace.sql` |
| Extended | ฟอร์มผู้ขาย 4 ขั้น ข้อมูลและค่าใช้จ่ายเพิ่มเติม โรงแรม/ห้องจากฐานกลาง ขั้นราคาและเอกสาร ตัวอย่างก่อนส่ง และร้านประเภท Hotel | `components/merchant.tsx`, `components/ui.tsx`, `components/voucher-details.tsx` |
| Created | หน้าจัดการแบบตารางและการ์ด ค้นหา/ตัวกรอง/แบ่งหน้า ฉบับร่าง ทำสำเนา และการส่งคำขอโรงแรมหรือห้อง | `components/seller-listings.tsx`, `lib/seller-listings.ts`, `app/globals.css` |
| Extended | คำสั่งเปลี่ยนสถานะ ตรวจรายใบ เติมสต๊อก ช่วงราคาแนะนำและนโยบายแก้ราคา การแจ้งเตือนในแอป | `lib/marketplace.ts`, `components/admin.tsx`, migration 002 |
| Created | Private Storage adapter และทางดาวน์โหลดไฟล์ตามใบที่จัดสรรให้ผู้ซื้อใน Local | `lib/voucher-document-storage.ts`, `app/api/orders/[orderId]/voucher-file/[slot]/route.ts` |
| Extended | อัปโหลดไฟล์จำนวนตรงตามใบ ไฟล์เก่า R2 ไฟล์ Supabase ส่วนตัว และสิทธิ์ดาวน์โหลดตามเจ้าของหรือแอดมิน | `lib/voucher-files.ts`, `app/api/voucher-files/`, `supabase/config.toml`, `.env.example`, `.env.production.example`, migration 004 |
| Extended | ผู้ขายส่งมอบไฟล์หรือส่งด้วยโหมดอัตโนมัติใน Local และอัปเดตพัสดุ/ค่าจัดส่งต่อใบหรือต่อคำสั่งซื้อ | `lib/marketplace.ts`, `components/transactions.tsx`, migration 003 |
| Fixed | ซ่อนประกาศที่หมดอายุหรือไม่มีพร้อมขายจากผู้ซื้อ จำกัดสิทธิ์ดูที่อยู่จัดส่ง และแก้ความคาดหวังเทสต์เพดานรูปรีวิว | `components/marketplace.tsx`, `components/catalog.tsx`, `app/api/review-photos/[key]/route.ts`, `tests/voucher-files.test.ts` |
| Verified locally | การทำสำเนาไม่ติดสต๊อก ตรวจรายการก่อนเปิดขาย กันขายใบสุดท้ายซ้ำ คืน reservation จ่ายซ้ำไม่ตัดซ้ำ ออเดอร์เดิมรักษาราคา เติมสต๊อกหลังขาย และหลักฐานจัดส่งเป็นข้อความ | `tests/marketplace.integration.ts`, `tests/browser.spec.ts` |
| Blocked / Unverified | Supabase Storage ผ่านการทดสอบจริงใน Local ส่วน bucket และ key ฝั่ง Production ยังไม่ได้ provision การเปิดขายด้วยเงินจริงและการโอนร้านต้องมี provider/account ที่อนุมัติและอนุญาต Production | `docs/seller-voucher-audit.md` |

## ผลทดสอบ Local

- Unit 123 รายการ และ Integration 16 รายการ ผ่าน รวม Opn mock ยอดผิด/จ่ายซ้ำ/จ่ายช้า การเข้ารหัส serial รูปหลักฐาน 20 MB และแจ้งเตือนรายวันไม่ซ้ำ
- Browser E2E ครบชุดผ่าน 6 รายการ รวมรูปหลักฐานขนส่งจริงบน Storage Local และไฟล์วอยเชอร์พร้อม serial ตามใบที่จัดสรร ผู้ซื้อเปิดก่อนจ่าย/ก่อนส่งไม่ได้ บัญชีอื่นเปิดไม่ได้
- Cloudflare build และ Wrangler production dry-run ผ่าน TypeScript, route generation, custom Worker และตรวจ artifact ว่าไม่เก็บไฟล์ dotenv และค่า server fallback ไม่ได้ deploy
- ตรวจ Production แบบอ่านอย่างเดียวก่อนทำงาน ไม่มีการ apply migration หรือ deploy จากงานนี้
