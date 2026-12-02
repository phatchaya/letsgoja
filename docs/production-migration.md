# ผลตรวจ Supabase Production — 2 ธันวาคม 2569

ปลายทาง: โปรเจกต์ `letsgoja`, Project Ref `nsuftclahdomrlhfkmmg`, API `https://nsuftclahdomrlhfkmmg.supabase.co` ฐานข้อมูล Production มี schema และข้อมูล DEMO ตามอนุมัติแล้ว ตรวจการเชื่อมต่อจริงผ่าน TLS และ Hyperdrive แล้ว ก่อนเปลี่ยนโดเมน แอปทดสอบซื้อขายจำลองบน workers.dev ผ่าน ดูผลใน [คู่มือ release](cloudflare-release.md)

ก่อนรันพบ public tables 0 ตาราง และไม่มีชื่อ relation ชนกับ migration ใช้ source `supabase/migrations/202612020001_marketplace.sql` ใน transaction พร้อม collision guard, lock timeout, statement timeout และ advisory lock เพิ่ม `app_migrations` เพื่อบันทึก version โดยไม่เปลี่ยนประวัติ migration ของ Supabase CLI

| รายการหลัง migration ครั้งแรก ก่อน seed DEMO | ผลที่อ่านกลับจาก Production |
| --- | --- |
| ตารางใน public | 21 (20 ตารางแอป + app_migrations) |
| ตารางที่เปิด RLS | 21 |
| สิทธิ์ตาราง/คอลัมน์ที่ anon หรือ authenticated ใช้ได้ | 0 |
| migration 202612020001_marketplace.sql | 1 record |
| settings.fee_bps | 1000 (10%) |
| users / hotels / offers / orders | 0 / 0 / 0 / 0 |

ผลข้างต้นเป็นสถานะหลัง migration ก่อนเจ้าของอนุมัติ seed DEMO เพิ่มเติม SHA-256 ของ SQL ที่รัน (source พร้อม transaction/security wrapper): `7f44bbf773f1ebbf5682fd167b735fc4ed225e0daf3e2b5b7bef470377d77dbb`

## การเชื่อมต่อที่ยืนยันแล้ว

แอป local ยังใช้ `.env.local` และ Supabase local แยกจาก Production `.env.production` ที่ถูก Git ข้ามและจำกัดสิทธิ์ตั้งค่า Production ครบแล้ว ทั้ง publishable key, `DATABASE_URL` และ `SESSION_SECRET` ใช้เฉพาะโปรเจกต์นี้ ตรวจ config และเชื่อม PostgreSQL แบบ read-only ด้วย TLS ที่ตรวจ CA/hostname สำเร็จ โดยอ่านได้ 21 ตาราง

- Node ใช้ direct PostgreSQL พร้อม public Supabase CA และ `rejectUnauthorized=true` ตรวจ hostname ตาม connection URL
- Workers ต้องมี binding `LETSGOJA_DB` ของ Hyperdrive `letsgoja-postgres` ID `8460a0617ec34fe698881512a619f675` ใช้ origin TLS `verify-full` กับ public CA, ปิด query cache และจำกัด origin connections ที่ 10
- ทุก environment ตรวจ API URL, database project และ `APP_ENV` ก่อนเปิด connection หรืออ่าน binding; Worker ที่ไม่มี binding จะหยุดโดยไม่ใช้ direct fallback
- Pool ใน Workers ใช้เฉพาะการทำงานปัจจุบันและปิดเมื่อเสร็จ Transaction ใช้ connection เดียวจน commit/rollback มี handler สำหรับ idle errors และไม่พิมพ์ error object ที่อาจแนบข้อมูล client

ตรวจ config โดยไม่เขียนฐานข้อมูลด้วย `node --env-file=.env.production scripts/check-env.mjs` คำสั่งนี้ตรวจ config เท่านั้น ผลการเชื่อมต่อจริงได้รับการตรวจแยกแล้ว workerd ในเครื่องที่พอร์ต 3002 ใช้ remote Hyperdrive เรียก `/api/state` ได้ 200 สามครั้งต่อเนื่องโดยไม่มี errors

## ข้อมูล DEMO Production ตามอนุมัติ

สคริปต์เฉพาะ `scripts/seed-web-demo.ts` สร้างข้อมูลเพิ่มใน Production ตามอนุมัติและรันสำเร็จสองครั้ง โดยครั้งที่สองไม่สร้างรายการซ้ำและไม่รีเซ็ตธุรกรรมเดิม:

| รายการเริ่มต้นของ DEMO | จำนวน |
| --- | --- |
| บัญชีแยกจาก local | 8 |
| โรงแรม | 10 |
| ประกาศ | 24 |
| วอยเชอร์เริ่มต้น | 49 |

ข้อมูลใช้ DEMO IDs และระบุว่าไม่ให้สิทธิเข้าพักจริง ข้อมูลเข้าถึงถูกสุ่มแยกแต่ละบัญชี ไฟล์ `.wrangler/production-test-accounts.json` ถูก Git ข้ามและมีสิทธิ์ `0600` ห้ามเผยแพร่ไฟล์นี้ จำนวนวอยเชอร์ที่ยังว่างอาจเปลี่ยนหลังทดสอบธุรกรรมจำลอง คำสั่ง `db:seed`/`db:migrate` ปกติยังจำกัดเฉพาะ local

## สถานะเผยแพร่

OAuth เฉพาะ workspace นี้สำเร็จและยืนยัน account ของ Worker `letsgoja` แล้ว Cloudflare Builds ยังปิดอยู่ เจ้าของผูก `letsgoja.app` กับ Worker นี้ใน Production ผ่าน Dashboard แล้ว การเปลี่ยน URL หน้าเว็บใช้ฐานเดิมและไม่ต้องรัน migration หรือ seed ซ้ำ Preview ยังรอ URL และฐานข้อมูลแยก

ผลทดสอบบน workers.dev ก่อนเปลี่ยนโดเมนครอบคลุมธุรกรรมทดสอบราคา 2,990 บาทบันทึกค่าฝากขาย 299 บาทและยอดสุทธิร้าน 2,691 บาทถูกต้อง การแย่งใบสุดท้ายสำเร็จเพียงหนึ่งคนและอีกคนได้รับ HTTP 409

แก้ OpenNext ที่อ่าน `.env*` แยกจาก Next และฝังค่า server ลง `.open-next/cloudflare/next-env.mjs` โดยปิดการดึงไฟล์ env ที่ขอบเขต extractor ของ OpenNext รุ่นที่ pin ไว้ ตัวแปรที่เลือกชัดเจนยังส่งเข้า Next เพื่อ inline ค่าสาธารณะ และ Worker อ่านค่าฝั่ง server จาก runtime bindings มี regression ที่ใช้ compiler และ copyEnvFile ของ OpenNext จริง อีกขั้นตอนลบสำเนา dotenv ออกจาก artifact ที่สร้างขึ้นแล้ว ตรวจ fallback ว่าง และหยุดหากพบ symlink หรือการตรวจผิดพลาด โดยไม่แตะไฟล์ env ต้นฉบับ ต้องตรวจ artifact หลัง build ทุกครั้งเมื่ออัปเกรด adapter ไฟล์ `.open-next/` ยังถูก Git ข้าม

Build ใช้ `DATABASE_URL` และ `SESSION_SECRET` แบบ sentinel ที่ผ่าน guard โดยไม่ส่ง private runtime secrets เข้า build ส่วน runtime ใช้ secrets จริงและ binding ของโปรเจกต์นี้เท่านั้น

ดู [ค่าที่ต้องตั้งบน Cloudflare](cloudflare-release.md) ก่อนเผยแพร่
