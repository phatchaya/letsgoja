# ผลตรวจ Supabase Production — 2 ธันวาคม 2569

ปลายทาง: โปรเจกต์ `letsgoja`, Project Ref `nsuftclahdomrlhfkmmg`, API `https://nsuftclahdomrlhfkmmg.supabase.co` ตรวจ URL ของ Dashboard ก่อนรันทุกครั้ง ฐานข้อมูล Production สร้าง schema ตามอนุมัติของเจ้าของแล้ว โดยไม่ deploy แอป ไม่ push และไม่แก้โปรเจกต์อื่น

ก่อนรันพบ public tables 0 ตาราง และไม่มีชื่อ relation ชนกับ migration ใช้ source `supabase/migrations/202612020001_marketplace.sql` ใน transaction พร้อม collision guard, lock timeout, statement timeout และ advisory lock เพิ่ม `app_migrations` เพื่อบันทึก version โดยไม่เปลี่ยนประวัติ migration ของ Supabase CLI

| รายการหลังรัน | ผลที่อ่านกลับจาก Production |
| --- | --- |
| ตารางใน public | 21 (20 ตารางแอป + app_migrations) |
| ตารางที่เปิด RLS | 21 |
| สิทธิ์ตาราง/คอลัมน์ที่ anon หรือ authenticated ใช้ได้ | 0 |
| migration 202612020001_marketplace.sql | 1 record |
| settings.fee_bps | 1000 (10%) |
| users / hotels / offers / orders | 0 / 0 / 0 / 0 |

ไม่มีการ seed บัญชีทดสอบ โรงแรม หรือวอยเชอร์ลง Production SHA-256 ของ SQL ที่รัน (source พร้อม transaction/security wrapper): `7f44bbf773f1ebbf5682fd167b735fc4ed225e0daf3e2b5b7bef470377d77dbb`

## การเชื่อมแอปที่ยังรอค่า

แอปบนเครื่องยังใช้ `.env.local` และ Supabase local แยกจาก Production มีไฟล์ `.env.production` ที่ถูก Git ข้ามและจำกัดสิทธิ์สำหรับเตรียมค่า Production ตั้ง publishable key จาก Dashboard ของโปรเจกต์นี้แล้ว ส่วน `DATABASE_URL` ยังรอเจ้าของกรอกบน Mac โดยตรง ไม่ส่งคีย์หรือรหัสผ่านในแชต และไม่ใช้ค่าจาก HelloWorld Go

- `DATABASE_URL`: connection string จากเมนู Connect ของโปรเจกต์นี้ พร้อมรหัสผ่านฐานข้อมูลเดิมและ TLS ตาม connection string ของ Supabase ใช้เฉพาะ server
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: publishable key ของโปรเจกต์ `nsuftclahdomrlhfkmmg`
- `SESSION_SECRET`: เตรียมค่าสุ่มใหม่เฉพาะ Let's Go Ja ไว้ในไฟล์แล้ว ห้ามนำไปใส่ `NEXT_PUBLIC_*`

หลังใส่ค่าแล้วตรวจปลายทางแบบไม่เขียนฐานข้อมูลด้วย `node --env-file=.env.production scripts/check-env.mjs` คำสั่งนี้ตรวจ config เท่านั้น ยังต้องตรวจการเชื่อมต่อ PostgreSQL แบบ read-only อีกครั้ง ไม่รัน seed Production

## ก่อน deploy ที่ยังต้องจัดการ

Cloudflare Worker `letsgoja` ปิด Builds ไว้ตามอนุมัติก่อน push ครั้งก่อน ยังไม่ deploy หรือแก้ DNS รอบนี้ ต้องกำหนด Preview และ Production แยกกันทั้งตอน build และ runtime

แก้ OpenNext ที่อ่าน `.env*` แยกจาก Next และฝังค่า server ลง `.open-next/cloudflare/next-env.mjs` โดยปิดการดึงไฟล์ env ที่ขอบเขต extractor ของ OpenNext รุ่นที่ pin ไว้ ตัวแปรที่เลือกชัดเจนยังส่งเข้า Next เพื่อ inline ค่าสาธารณะ และ Worker อ่านค่าฝั่ง server จาก runtime bindings มี regression ที่ใช้ compiler และ copyEnvFile ของ OpenNext จริง อีกขั้นตอนลบสำเนา dotenv ออกจาก artifact ที่สร้างขึ้นแล้ว ตรวจ fallback ว่าง และหยุดหากพบ symlink หรือการตรวจผิดพลาด โดยไม่แตะไฟล์ env ต้นฉบับ ต้องตรวจ artifact หลัง build ทุกครั้งเมื่ออัปเกรด adapter ไฟล์ `.open-next/` ยังถูก Git ข้าม

ปรับ PostgreSQL ให้ Preview/Production ใช้ pool เฉพาะการทำงานหนึ่งครั้งและปิดเมื่อเสร็จ เพื่อไม่ใช้ socket ข้าม request บน Workers โดย transaction ยังใช้ connection เดียวกันจน commit/rollback

ดู [ค่าที่ต้องตั้งบน Cloudflare](cloudflare-release.md) ก่อนเผยแพร่
