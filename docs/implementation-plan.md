# Let's Go Ja — รอบพัฒนาแรก

สเปกหลัก: CODEX_PROMPT_TH.md และคำสั่งผู้ใช้วันที่ 2026-12-02 ซึ่งเปลี่ยน SQLite เป็น Supabase PostgreSQL และแยก environment ชัดเจน ผู้ใช้อนุญาตให้เริ่มพัฒนาและทดสอบใน workspace นี้แล้ว

## สถาปัตยกรรม

Next.js App Router + TypeScript, PostgreSQL ใน Supabase CLI project `letsgoja` เท่านั้น ใช้ app session แบบ cookie HttpOnly และ scrypt hash โดยไม่ใช้ Supabase Auth จึงไม่มี Auth redirect ข้าม environment แอปเรียกฐานข้อมูลจาก server เท่านั้น ปิด public access ของตารางส่วนตัวด้วย RLS และ revoke

รักษาภาพ ฟอนต์ ภาษาไทย และโครงสร้างค้นหา/เทียบร้านจากม็อกอัปเดิม แยกหน้า public กับ private ใช้ API ชุดเดียวสำหรับเว็บและ LINE mock

## งานและการตรวจรับ

- [x] Environment: preflight `APP_ENV` และ app/API/database URL; ปิด local/preview ที่ชี้ production; local Supabase ports 55421/55422 เพื่อแยกจากโปรเจกต์อื่น; เตรียม Cloudflare OpenNext โดยไม่ deploy
- [x] PostgreSQL: migration และ seed ซ้ำได้ 10 โรงแรม 24 ข้อเสนอ 49 ใบ; row lock/unique constraints กันขายซ้ำ; ledger และ snapshot ราคากับค่าฝากขาย
- [x] สมาชิก: สมัคร buyer เท่านั้น, login/logout/profile, HttpOnly session, Origin+CSRF, server authorization, LINE mock proof/link/login และ verify adapter จริง
- [x] หน้าร้าน: ค้นไทย/alias/งบ/ชนิดบัตร, โรงแรมรวมหลายร้าน, เงื่อนไข/รีวิว, checkout และราคาอ้างอิง
- [x] ร้านและแอดมิน: สมัครร้าน/ตรวจร้าน/ประกาศ/โปรไฟล์/เรต/ค่าฝากขาย/เคส/ประวัติ
- [x] Transaction: reserve → pay → send → receive → ledger; fail/cancel/expire คืนครั้งเดียว; refund quarantine; resend; stock and secret ownership checks
- [x] Verify: unit environment/pricing/LINE, integration PostgreSQL บนฐานว่างและ concurrent last voucher, browser buyer/seller/admin แยก session ทั้ง digital/paper, build และบันทึกข้อจำกัดจริง

## Review focus

1. สองคำขอแย่งใบสุดท้ายได้รวมหนึ่งใบ
2. การเรียก pay/receive/refund ซ้ำไม่เพิ่มยอด
3. ผู้ซื้อคนอื่น/ร้านอื่นเข้าบัตรหรือแก้ออเดอร์ไม่ได้
4. Preview ขาดค่าไม่ fallback ไป production และไม่ขวาง local
5. ป้ายประหยัดซ่อนเมื่อวันพัก/เงื่อนไข/ค่าบังคับไม่ตรงกัน

ไม่มีการเปลี่ยน cloud migration, deploy, DNS หรือสร้าง cloud project ในรอบนี้
