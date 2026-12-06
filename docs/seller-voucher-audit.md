# ตรวจระบบจัดการวอยเชอร์ LetsGoJa

ตรวจ Git ถึง `ceab949` และ Working Tree รวมงานรูปรีวิวกับไฟล์จริงที่ยังไม่ได้ commit อ้างอิงสเปก Seller Voucher Management System ที่ผู้ใช้แนบ

ตรวจ Production แบบ read-only พบ 21 ตารางใน public เปิด RLS ทั้งหมด มี migration `202612020001_marketplace.sql` และไม่มี Supabase Storage bucket ในโปรเจกต์นี้ ส่วน Cloudflare ใช้ R2 เดิมสำหรับรูปรีวิวและไฟล์วอยเชอร์ Baseline integration ผ่าน 13 รายการ ชุด unit ใน sandbox ผ่าน 114 จาก 116 โดยรายการหนึ่งถูกบล็อกการเปิด TCP และอีกหนึ่งคาดเพดานรูปรีวิว 10 MB ตามค่าเก่า

| ฟีเจอร์ | สถานะก่อนแก้ | หลักฐาน | งานที่เหลือ | Action |
| --- | --- | --- | --- | --- |
| Next.js, Cloudflare, Supabase PostgreSQL แยกโปรเจกต์, GitHub, LINE แบบปิด | COMPLETE | package.json, wrangler.jsonc, lib/env-schema.mjs, docs/production-migration.md, Git remote | คงโครงสร้างเดิม | SKIP |
| Session, CSRF, server RBAC, RLS และ revoke สิทธิ์ Data API | COMPLETE | lib/auth.ts, lib/http.ts, migration 001, integration RLS | คงระบบ session และใช้กับทางเข้าใหม่ | SKIP |
| Seller Center, ภาพรวมรายได้จำลอง, ประวัติและโปรไฟล์ | PARTIAL | components/merchant.tsx, stores, orders, ledger | เพิ่ม Hotel และการจัดการประกาศ | EXTEND |
| รายการประกาศ, mobile cards, จัดการสต๊อกและวันหมดอายุ | PARTIAL | components/merchant.tsx, offers, voucher_units | ค้นหา ตัวกรอง จัดเรียง แบ่งหน้า ตาราง และสถานะรายใบ | EXTEND |
| ฟอร์มสร้าง/แก้ สองชนิด และ Preview | PARTIAL | OfferEditor, lib/voucher-details-input.ts | แบ่งขั้น ค้นหาโรงแรม เพิ่มข้อมูลที่ขาด ยืนยันสิทธิ์และบันทึกร่าง | EXTEND |
| ฐานโรงแรมกลางและ room selector | PARTIAL | hotels FK, datalist จากประกาศ | เพิ่มทางขอโรงแรม/ห้อง และห้องจากข้อมูลกลาง | EXTEND |
| Draft และ Duplicate ที่ไม่คัดลอกไฟล์ลับ | MISSING | offers status constraint และ offer.save รองรับส่งตรวจเท่านั้น | บันทึกและทำสำเนาเฉพาะข้อมูล | CREATE |
| ราคา สตางค์ ค่าธรรมเนียม Admin, OTA อ้างอิง, ราคาตลาด | PARTIAL | settings, direct_rates, lib/pricing.ts | ต้นทุนส่วนตัว ค่าธรรมเนียม demo 2% และสรุปรายรับรวม | EXTEND |
| อัปโหลดไฟล์จริงแยกใบและรูปรีวิว | PARTIAL | app/api/voucher-files, app/api/review-photos, R2 | ผูกไฟล์กับใบแบบคงที่ เพิ่ม private Supabase Storage เมื่อ provision ได้ | EXTEND |
| เพดานรูปรีวิว 20 MB | BUG | lib/review-photo.ts และ tests/voucher-files.test.ts ใช้ความคาดหวังคนละค่า | ปรับเทสต์ให้ตรงพฤติกรรม 20 MB | FIX |
| สถานะประกาศและ Admin Review | PARTIAL | offers, offer.review, components/admin.tsx, audit_logs | กฎเปลี่ยนสถานะ ปฏิเสธ หยุด/เปิดเอง และบันทึกการตรวจรายใบ | EXTEND |
| ข้อมูลสาธารณะและข้อมูลที่อยู่จัดส่ง | BUG | snapshot อ่านประกาศหมดอายุ/หมดสต๊อก, orderMap ส่งที่อยู่ก่อนจ่าย, review photo GET | จำกัด visibility และเผยเฉพาะฟิลด์ที่อนุญาต | FIX |
| จองรายใบ ล็อกกันขายซ้ำ คืนใบเมื่อหมดเวลา และ quarantine หลังคืนเงิน | COMPLETE | voucher_units, orders, lib/marketplace.ts, integration race/expiry/refund | คง transaction และทดสอบถดถอย | SKIP |
| Snapshot ราคา ยอดเงินและ ledger แบบจำลอง | COMPLETE | orders, payments, ledger, test จ่ายซ้ำ | คงยอดตามคำสั่งซื้อเดิม | SKIP |
| จ่ายจริง Webhook, เงินพักและจ่ายร้านจริง | BLOCKED | lib/env-schema.mjs อนุญาตเฉพาะ simulated, ไม่มี provider ที่อนุมัติ | ใช้โหมดจำลองและระบุข้อจำกัด | REPORT |
| ส่ง E-Voucher แบบ manual | PARTIAL | order.send, order detail และรหัสเดิม | แยกสิทธิ์ดาวน์โหลดไฟล์ตามใบและออเดอร์ | EXTEND |
| Auto Delivery | MISSING | order.pay ไม่มีการส่งอัตโนมัติ | เฉพาะใบที่ตรวจแล้วและผลจ่ายจาก server ในโหมดทดสอบที่ปลอดภัย | CREATE |
| Physical Voucher | PARTIAL | checkout บังคับที่อยู่เฉพาะกระดาษ, order.send บันทึก tracking/carrier | ค่าจัดส่ง ระยะเตรียมส่ง หลักฐาน สถานะขนส่ง | EXTEND |
| Notifications | PARTIAL | notifications, paid/sent/received/case events | เพิ่มแจ้งผลประกาศ สต๊อกต่ำ วันหมดอายุแบบกันซ้ำ | EXTEND |
| Mobile, validation, browser, regression | PARTIAL | CSS เดิม, tests/browser.spec.ts, tests/marketplace.integration.ts | เพิ่มเทสต์เส้นทางใหม่และรันเครื่องมือที่โปรเจกต์มี | EXTEND |

## แผน Local

1. เพิ่ม migration ต่อจากตารางเดิมสำหรับสถานะ ข้อมูลร่าง และการตรวจรายใบ ให้รายการเดิมอ่านได้
2. เพิ่มคำสั่งบันทึกร่าง ทำสำเนา และจัดการสถานะผ่าน API เดิม พร้อมปรับ UI ผู้ขายและแอดมิน
3. ใช้รหัสใบเดิมเชื่อมไฟล์อย่างคงที่ จำกัดสิทธิ์ผู้ซื้อหลังส่งมอบ และรักษา R2 เก่า เพิ่ม bucket/adapter Supabase สำหรับการตั้งค่าใหม่
4. ต่อสถานะส่งมอบและการแจ้งเตือนโดยใช้ orders, deliveries และ notifications เดิม
5. รัน tests, build และรายงานสิ่งที่ต้องตั้งค่าบน Production ก่อนขออนุญาต release
