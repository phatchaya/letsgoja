# Let's Go Ja · เลทส์โกจ้า

ตลาดวอยเชอร์โรงแรมภาษาไทย: Next.js 16.4.6 + React 19.3.1 + TypeScript + PostgreSQL 17 ของ Supabase CLI 3.5.0 เงินและบัตรเป็นข้อมูลจำลอง ซื้อบัตรแล้วต้องโทรจองวันเข้าพักกับโรงแรมเองตามห้องว่าง

โปรเจกต์ `letsgoja` แยกโค้ด ฐานข้อมูล และ config เผยแพร่เว็บ เก็บม็อกอัปเดิมใน `mockup/`, ภาพอ้างอิงใน `reference/`, README ชุดเริ่มต้นใน `docs/starter-readme.md` ใช้ `CODEX_PROMPT_TH.md` เป็นสเปก โดยคำสั่งล่าสุดของเจ้าของเปลี่ยน SQLite เป็น Supabase PostgreSQL

## เปิดครั้งแรก

ใช้ Node.js 22 ขึ้นไป (ทดสอบด้วย 24.19.0), npm และ Docker Desktop ที่ทำงานอยู่:

```bash
npm install
npm run supabase:start
npm run env:local
npm run env:check
npm run db:migrate
npm run db:seed
npm run dev
```

เปิด **http://localhost:3001** หากพอร์ตไม่ว่าง ตัวเปิดแอปจะเลือกพอร์ตถัดไปและพิมพ์ URL จริง พร้อมตั้งค่า Origin ให้ตรงกับพอร์ตนั้น

## เปิดครั้งถัดไป

```bash
cd /Users/phatchayapornpirom/Documents/letsgoja
npm run supabase:start
npm run dev
```

`.env.local` สร้างจากสถานะของ local stack ใน workspace นี้เท่านั้น ถูก Git ข้ามและตั้งสิทธิ์ไฟล์ 600 หากสร้าง stack ใหม่ให้รัน `npm run env:local` ซ้ำ ไม่ต้องส่งคีย์ในแชต

## บัญชีสาธิตเฉพาะ local

บัญชีในตารางใช้เฉพาะ local ไม่ใช่บัญชีเปิดบริการจริง คำสั่ง `db:seed` และ `db:migrate` ปฏิเสธ environment ที่ไม่ใช่ local ส่วนข้อมูลสาธิต Production ใช้สคริปต์และบัญชีแยกตามอนุมัติ

| บทบาท | อีเมล | การทดสอบ |
| --- | --- | --- |
| ผู้ซื้อ | buyer@letsgoja.test | ซื้อและยืนยันรับ |
| ผู้ซื้อคนที่สอง | buyer2@letsgoja.test | แย่งใบสุดท้าย/ตรวจสิทธิ์ |
| บล็อกเกอร์ | seller@letsgoja.test | ร้านเที่ยวไปด้วยกัน |
| เอเจนซี่ | seller2@letsgoja.test | ร้านออกไปสักวัน/สิทธิ์ข้ามร้าน |
| แอดมิน | admin@letsgoja.test | ตรวจร้าน ประกาศ เคส ราคา ค่าฝากขาย |

สมัครเองได้เฉพาะผู้ซื้อ ยื่นเปิดร้านที่ `/merchant` ได้สองประเภท ให้แอดมินอนุมัติ ผู้ขายซื้อสินค้าในบัญชีเดียวกันได้ ทุกบทบาทแก้โปรไฟล์ที่ `/profile`

ในฟอร์มลงขาย เลือกรูปวอยเชอร์ JPG, PNG หรือ WebP ไม่เกิน 12 MB เพื่ออ่านตัวอักษรไทยและอังกฤษในเบราว์เซอร์ โปรแกรมอ่านรูปและโมเดลภาษามาจากเว็บนี้ รูปและข้อความ OCR ดิบอยู่ในเครื่องผู้ขาย ข้อมูลที่อ่านได้เป็นข้อเสนอในฟอร์ม ให้ตรวจวันเริ่มใช้ คืนที่เข้าพักได้ ช่วงงดใช้ และอีเมลจองเทียบกับต้นฉบับ แล้วกรอกราคา จำนวนใบ และเงื่อนไขที่ยังขาดก่อนส่งแอดมิน

## ทดลองซื้อขาย

1. ใช้ browser ปกติและอีก profile/Incognito เพื่อแยก session ผู้ซื้อกับผู้ขาย
2. ค้น “เมอเว่นพิค พัทยา” ที่ `/hotels` → เข้าโรงแรม → เทียบ 5 ร้าน → เลือกร้านเที่ยวไปด้วยกัน
3. ตรวจเงื่อนไขและที่อยู่ → สร้างออเดอร์ (กันใบ 15 นาที) → กด **ชำระเงินจำลองสำเร็จ**
4. ผู้ขายเปิด `/merchant` และออเดอร์เดียวกัน ส่งรหัสตัวอย่างหนึ่งรหัสต่อใบ เช่น `DEMO-MY-FIRST-VOUCHER` หรือกรอกขนส่งและเลขพัสดุสำหรับกระดาษ
5. ผู้ซื้อเปิดบัตร ตรวจสอบ แล้วติ๊กยืนยันรับ ระบบบันทึกค่าฝากขายและยอดสุทธิครั้งเดียว ร้านเห็นยอดรอจ่ายแยกจากยอดได้รับ
6. ค่าฝากขายเริ่ม 10% ของกำไรต่อใบ (ราคาขายหักต้นทุนต่อใบ) กำไรเป็นศูนย์หรือติดลบไม่คิดค่าฝากขาย ต้องระบุต้นทุนก่อนเปิดขาย ไม่คิดจากค่าจัดส่ง ออเดอร์เก่ารักษาค่าฝากขายที่บันทึกไว้ตอนซื้อ การส่งมอบอย่างเดียวไม่ปล่อยยอด
7. ก่อนยืนยันรับ เปิดเคสที่ออเดอร์หรือ `/support` ได้ แอดมินสั่งส่งใหม่หรือคืนเงินจำลอง ใบคืนเงินจะพักตรวจ ไม่คืนเข้าสต็อกอัตโนมัติ

ข้อมูลเริ่มต้น 10 โรงแรม 24 ประกาศ 49 ใบ หลังทดสอบจำนวนลดตามธุรกรรมจริง Seed ซ้ำไม่ล้างออเดอร์ ไม่รีเซ็ตสต็อกหรือรหัสผ่านเดิม

## LINE

เปิด `/line` → เลือก LINE ทดสอบ A → ยืนยันตัวตน → เข้าบัญชีเว็บเดิมหากยังไม่ได้เข้า → ยืนยันตัวตนอีกครั้ง → ยืนยันเชื่อมบัญชี หลังออกจากเว็บและเข้าผ่าน LINE จำลองเดิม จะเห็นออเดอร์เดิม ไม่รวมบัญชีจากชื่อหรืออีเมล

สามทางเข้า `/hotels`, `/me/vouchers`, `/support` ใช้ API และสิทธิ์เดียวกับเว็บ Mock adapter ใช้เฉพาะ `APP_ENV=local`; preview/production ปิดไว้ คีย์ LINE ว่างไม่ขวางบัญชีเว็บ โหมดจริงเตรียม LIFF SDK และ Verify ID Token adapter แล้ว ดู [คู่มือ LINE](docs/line.md)

## Environment และคลาวด์

| Environment | URL หน้าเว็บ | Supabase host/ref | สถานะ |
| --- | --- | --- | --- |
| local | http://localhost:3001 หรือ URL ใน terminal | CLI letsgoja; API127.0.0.1:55421, DB55422 | ในเครื่องเท่านั้น |
| preview | รอ Preview URL จริง | รอโปรเจกต์ทดสอบ/Preview Branch แยก | รอตั้งค่า |
| production | https://letsgoja.app | nsuftclahdomrlhfkmmg.supabase.co | Cloudflare ผูกโดเมนกับ Worker `letsgoja` แล้ว |

ดู [docs/environments.md](docs/environments.md) สำหรับตำแหน่งกรอกค่า `APP_ENV` เลือกชุดโดยตรง; `NODE_ENV=production` ใช้กับ preview ได้ แยก frontend `NEXT_PUBLIC_APP_URL`, API `NEXT_PUBLIC_SUPABASE_URL`, publishable key และ server `DATABASE_URL` ซึ่งต้องเป็นโปรเจกต์เดียวกัน Guard บล็อก production ref ใน local/preview ทั้ง API URL และ direct/pooler database URL

บน Cloudflare ต้องกำหนด `NEXT_PUBLIC_*` แยกชุด **ก่อน build** ให้ตรง runtime ใช้ค่าฝั่ง server แบบ sentinel สำหรับ build; เก็บ `DATABASE_URL`/`SESSION_SECRET` จริงเฉพาะ runtime secrets ของ Worker ใช้ OpenNext Workers + `nodejs_compat` และ binding `LETSGOJA_DB` ของ Hyperdrive `letsgoja-postgres` ที่ตรวจ TLS ต้นทางแบบ `verify-full`, ปิด cache และจำกัด origin connections ที่ 10 ดู [คำสั่ง build/deploy](docs/cloudflare-release.md)

ปลายทางคือ Supabase ref **nsuftclahdomrlhfkmmg** และ Worker **letsgoja** ใน account ที่ยืนยันแล้ว OAuth ของ workspace นี้สำเร็จ ตั้ง `NEXT_PUBLIC_APP_URL=https://letsgoja.app` ทั้งก่อน build และใน runtime เพื่อให้การเข้าสู่ระบบและการซื้อขายใช้ origin เดียวกัน

Production มีข้อมูลสาธิตแยกจาก local: 8 บัญชี, 10 โรงแรม, 24 ประกาศ และวอยเชอร์เริ่มต้น 49 ใบ Seed สองครั้งยืนยันว่าไม่สร้างรายการซ้ำ ข้อมูลมีป้าย DEMO และไม่ให้สิทธิเข้าพักจริง ข้อมูลเข้าถึงถูกสุ่มแยกแต่ละบัญชีและเก็บใน `.wrangler/production-test-accounts.json` สิทธิ์ `0600` ไม่เข้า Git ดู [ผลตรวจ Production](docs/production-migration.md)

## ทดสอบ

```bash
npm test
npm run typecheck
npm run test:integration
npm run test:e2e
npm run build
npm run cf:build
npm audit
```

Integration รีเซ็ตเฉพาะฐาน **letsgoja_test** บน local55422 เริ่ม schema ว่างแล้ว migrate/seed ซ้ำ ทดสอบสอง PostgreSQL connection แย่งใบสุดท้าย, late payment, cancel/expiry, pay/receive/refund ซ้ำ, RLS, แยกสิทธิ์, กระดาษ/E-Voucher และเคสส่งใหม่ ไม่รีเซ็ตฐานข้อมูลแอป

Browser tests ใช้ Chrome บน Mac `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` หากพอร์ตเปลี่ยนให้ตั้ง `PLAYWRIGHT_BASE_URL=http://localhost:<port>` ก่อนรัน ภาพและไฟล์ชั่วคราวเก็บใน `/tmp`

แอปใช้ scrypt และ HttpOnly session ของตนเอง ไม่ใช้ Supabase Auth จึงไม่มี Auth callback ข้าม environment บัตรส่วนตัวตรวจเจ้าของบน server ไม่วางใน public ก่อนเปิดรับธุรกรรมจริงยังต้องทดสอบ LINE iOS/Android ผู้รับชำระจริง และสิทธิ์รูปภาพเชิงพาณิชย์ตาม `NOTICES.txt`


## ผลทดสอบรอบก่อนเปลี่ยนโดเมน 2 ธันวาคม 2569

ผลฝั่งคลาวด์ในตารางนี้ทดสอบผ่าน `https://letsgoja.helloworld-go-official.workers.dev`

| รายการ | ผล |
| --- | --- |
| npm test | ผ่าน 85 ข้อ ไม่มีข้อข้าม |
| npm run test:integration | ผ่าน 13 ข้อ จาก schema ว่างบน letsgoja_test |
| npm run test:e2e | ผ่าน 5 เส้นทาง บน Chrome และ PostgreSQL local จริง |
| npm run typecheck / build | ผ่าน |
| npm run cf:build | ผ่าน สร้าง Worker bundle ในเครื่อง ไม่ deploy |
| Production PostgreSQL แบบ read-only | TLS ผ่าน และอ่านได้ 21 ตาราง |
| workerd พอร์ต 3002 + remote Hyperdrive | `/api/state` 200 สามครั้งต่อเนื่อง ไม่มี errors |
| เว็บ Production จริง | API 200 สามครั้ง; ผู้ซื้อ/ผู้ขาย/แอดมินล็อกอินผ่าน; ซื้อ–ชำระจำลอง–ส่ง–รับ–ledger ผ่าน |
| แย่งใบสุดท้ายบนเว็บจริง | ผู้ซื้อสอง session พร้อมกัน: สำเร็จ 1 ราย อีกคน HTTP 409; ยกเลิกใบที่จองทดสอบแล้ว |
| npm audit | ไม่พบช่องโหว่ รวม dev dependencies |
| ตรวจไฟล์ public 67 ไฟล์ | ไม่พบค่า SESSION_SECRET หรือ DATABASE_URL |

ทดสอบผู้ซื้อ/ผู้ขายคนละ session ทั้ง digital และกระดาษ, ออเดอร์หลังรีเฟรช, LINE เชื่อมซ้ำ/ชน/กลับบัญชีเดิม, ปฏิเสธเจ้าของผิดราย, CSRF, ซื้อใบสุดท้ายพร้อมกันสอง session ทั้ง PostgreSQL และ HTTP, เปิดร้านเอเจนซี่–ตรวจตัวอย่าง–อนุมัติประกาศ, ค้นไทย/ไม่มีผลลัพธ์/กดย้อนกลับ และจอ1440×1000/390×844 โดยไม่พบ app console errors หรือแนวนอนล้น

Local app ที่ส่งมอบ: http://localhost:3001 — Supabase API http://127.0.0.1:55421 (CLI project letsgoja)

Production ref `nsuftclahdomrlhfkmmg` มี 21 ตาราง เปิด RLS ครบ และมีข้อมูล DEMO ตามอนุมัติแล้ว เผยแพร่ Worker version `5ba49437-59c1-4974-a155-053ae5f5a4f3` แก้หน้าเว็บที่เกิน CPU ระหว่าง SSR ด้วย client-only wrapper ตรวจ HTML 6 เส้นทางและ RSC ได้ 200 และทดสอบธุรกรรมจำลองบนรุ่นนี้ซ้ำผ่านแล้ว Preview URL/ฐาน preview, LINE channel จริงบน iOS/Android และการรับชำระเงินจริงยังไม่พร้อม รอบนี้ยังไม่ได้ตรวจภาพในเบราเซอร์ ดูรายละเอียดใน [คู่มือ release](docs/cloudflare-release.md)
