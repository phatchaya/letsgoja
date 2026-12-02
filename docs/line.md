# การเตรียม LINE สำหรับรอบเปิดบริการ

Local ใช้ LINE จำลอง ไม่มีการสร้าง channel แก้ rich menu หรือส่งข้อความจริง

ใช้ Provider เดียวกันสำหรับ MINI App/Login และ Messaging API ของ OA แยก Developing/Published ให้ตรง environment ตั้ง endpoint เป็น frontend HTTPS ของชุดนั้น ขอ `openid`; ใช้ `profile` เฉพาะเมื่อจำเป็น

ตัวอย่างสำหรับคู่มือ OA Manager ให้แทน LIFF ID จาก Console ก่อนเผยแพร่ ไม่แสดง placeholder ให้ลูกค้ากด:

| เมนู | MINI App | LINE Login LIFF |
| --- | --- | --- |
| ซื้อวอยเชอร์ | https://miniapp.line.me/{LIFF_ID}/hotels | https://liff.line.me/{LIFF_ID}/hotels |
| วอยเชอร์ของฉัน | https://miniapp.line.me/{LIFF_ID}/me/vouchers | https://liff.line.me/{LIFF_ID}/me/vouchers |
| ติดต่อแอดมิน | https://miniapp.line.me/{LIFF_ID}/support | https://liff.line.me/{LIFF_ID}/support |

Backend ส่ง raw ID token ไป [LINE Verify ID Token](https://developers.line.biz/en/reference/line-login/#verify-id-token) แล้วตรวจ audience, issuer และ expiration ไม่ใช้ subject/profile ที่ browser ส่งเองเป็นหลักฐาน เก็บ LINE_PROVIDER_ID, LINE_LOGIN_CHANNEL_ID และ LINE_LIFF_ID ให้ตรงชุด LINE_OA_ADD_FRIEND_URL เป็นทางเลือกเพิ่มเพื่อนแยกจากการล็อกอิน

การเชื่อมเดิมต้องมี session เว็บ, opaque proof5นาทีผูก session และการยืนยัน ใช้ unique constraint ป้องกันเชื่อมข้ามบัญชี ไม่รวมบัญชีจากอีเมลหรือชื่อ กลับเส้นทางภายในที่ตรวจแล้ว

ก่อนเปิดจริงทดสอบครบสามเมนูบน iOS/Android, ปฏิเสธ consent, SDK ขัดข้อง, กลับจากแอปธนาคารสู่ออเดอร์เดิม และข้อมูลสต็อก/บัญชีตรงกัน ระบบ Messaging/webhook ยังปิดอยู่ รอบถัดไปต้องตรวจลายเซ็น raw body และ deduplicate event ก่อนเปิดใช้
