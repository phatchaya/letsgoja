# Environment และการเตรียม Cloudflare

`APP_ENV=local|preview|production` เป็นตัวเลือกชุดข้อมูลโดยตรง ส่วน `NODE_ENV` เป็นโหมดคอมไพล์ของ Next.js จึงใช้ `APP_ENV=preview NODE_ENV=production` ได้ ค่า frontend `NEXT_PUBLIC_APP_URL` แยกจาก `NEXT_PUBLIC_SUPABASE_URL` และ `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; `DATABASE_URL` และ `SESSION_SECRET` ใช้เฉพาะ server ห้ามใส่ prefix `NEXT_PUBLIC_`

| Environment | Frontend | Supabase | สถานะ |
| --- | --- | --- | --- |
| local | `http://localhost:3001` หรือพอร์ตถัดไปที่ว่าง | API `127.0.0.1:55421`, PostgreSQL `127.0.0.1:55422`, Studio `localhost:55423` | โปรเจกต์ CLI `letsgoja` ใน workspace นี้ |
| preview | รอ URL แยก | รอโปรเจกต์และ publishable key แยก | ไม่เติมด้วย production; ขาดค่าแล้วหยุดเฉพาะคำสั่ง preview |
| production | เจ้าของระบุ `https://letsgoja.com` | `https://nsuftclahdomrlhfkmmg.supabase.co` | schema พร้อม 21 ตารางตามอนุมัติ; ยังไม่เชื่อมแอป/deploy; publishable key ตั้งแล้ว; รอ DATABASE_URL จริง |

## เปิดในเครื่อง

ใช้ Node.js 22.15 ขึ้นไปในสาย 22 หรือ 24 ขึ้นไป (Cloudflare build เลือกสาย 24)และ Docker Desktop ที่ทำงานอยู่ ติดตั้ง dependencies ใน workspace นี้ด้วย `npm install` จากนั้น:

```bash
npm run supabase:start
node scripts/local-env.mjs
npm run env:check
npm run db:migrate
npm run db:seed
npm run dev
```

คำสั่ง CLI ระบุ `--workdir` ของโปรเจกต์นี้เสมอ โดยไม่ใช้ project link หรือค่าจดจำจากโปรเจกต์อื่น `local-env.mjs` เรียก `supabase status -o json` ใน workspace เท่านั้น ตรวจ URL ก่อนเขียน `.env.local` ที่ถูก gitignore และจำกัดสิทธิ์ไฟล์ สร้าง SESSION_SECRET แบบสุ่ม และไม่พิมพ์คีย์ออกจอ อย่าใช้ DATABASE_URL ของอีกโปรเจกต์ที่พอร์ตอื่น และอย่า stop/reset container ของโปรเจกต์อื่น

ตัวเปิด Next อ่านเฉพาะ `.env.local` เมื่อ APP_ENV ยังว่างหรือเป็น local โดยคงค่าที่ระบุจาก shell ไว้ หากระบุ `APP_ENV=preview` จะไม่อ่าน local แม้ preview ขาดค่า และปิดการอ่าน dotenv อัตโนมัติของ Next เพื่อกัน `.env.production` ปะปน `dev` และ `start` ตรวจพอร์ตตั้งแต่ 3001 แล้วตั้ง `NEXT_PUBLIC_APP_URL` ให้ตรงก่อนเปิด Next; ดู URL ที่บันทึกใน terminal

## Preview ที่ยังไม่ตั้งค่า

คัดลอก `.env.preview.example` เป็น `.env.preview` ที่ถูก gitignore แล้วเติม app URL, Supabase project URL/publishable key, DATABASE_URL และ SESSION_SECRET ของ preview เอง ก่อน build ระบุไฟล์อย่างชัดเจน:

```bash
node --env-file=.env.preview scripts/run-next.mjs build
node --env-file=.env.preview scripts/cloudflare-build.mjs
```

ถ้ารัน `APP_ENV=preview npm run build` โดยยังไม่เติมค่าจะหยุดก่อน Next เริ่มคอมไพล์ local ยังทำงานได้ตามเดิม Guard ปฏิเสธ production ref ทั้งใน API URL, direct database host และ pooler username `postgres.<project-ref>` รวมถึง `SUPABASE_PROJECT_REF` การตรวจฐานข้อมูลทำก่อนเปิด connection; preview API กับ database ต้องเป็นโปรเจกต์เดียวกันที่แยกจาก production

## Session, LINE และการชำระ

แอปใช้ session cookie ของแอปเองและรหัสผ่าน scrypt ไม่ได้ใช้ Supabase Auth ดังนั้น Auth Site URL/redirect list ใน Supabase ไม่ใช่ค่า frontend และไม่เป็นตัวเลือก environment `auth.site_url` ใน local config จึงไม่ถูกนำมาใช้ล็อกอินของแอป

`LINE_MODE=mock` อนุญาตเฉพาะ APP_ENV local รวมถึง local tests; preview และ production ใช้ `disabled` จนมี channel จริง ถ้าตั้ง `real` ต้องมี `LINE_PROVIDER_ID`, `LINE_LOGIN_CHANNEL_ID` และ `LINE_LIFF_ID` ที่ตรง environment เดียวกัน Backend ใช้ provider + verified subject เพื่อผูกตัวตน LIFF ID ไม่ใช่ proof การล็อกอิน รอบนี้ `PAYMENTS_MODE=simulated` เท่านั้น

## Cloudflare ที่เตรียมไว้

ใช้ OpenNext สำหรับ Cloudflare Workers พร้อม `nodejs_compat`, worker bundle `.open-next/worker.js` และ asset binding `ASSETS` ใน `wrangler.jsonc` เจ้าของระบุว่า Worker production ที่มีอยู่คือ `letsgoja` จึงตั้งทั้ง production name และ `WORKER_SELF_REFERENCE` ให้ตรงกัน ส่วนชื่อ local build แยกเป็น `letsgoja-local-build` และ `letsgoja-preview` ยังเป็นตัวอย่างที่ไม่ยืนยัน ต้องตรวจ cloud settings และชื่อ preview ที่มีอยู่จริงก่อน deploy ห้ามสร้าง Worker ซ้ำจากชื่อตัวอย่างโดยอัตโนมัติ ยืนยัน account ID จาก Dashboard แล้วและระบุเฉพาะ production config ใน workspace นี้ ส่วน route, DNS และการผูกโดเมนยังต้องตรวจปลายทางจริงก่อนเผยแพร่ `npm run cf:build` ตรวจ environment แล้ว build เท่านั้น ไม่เรียก login/link/migrate/deploy/upload หรือสร้าง bucket

ก่อน deploy ในอนาคตต้องตั้ง runtime vars/secrets ของ environment เดียวกับ build ให้ครบ โดยเฉพาะ publishable key, DATABASE_URL และ SESSION_SECRET และทดสอบ bundle ใน Workers runtime พร้อม connection TLS/pooler จริง แยก build ของ preview/production เพราะ `NEXT_PUBLIC_*` ถูกฝังตอน build; ตัวเปิด OpenNext ปิด extractor ที่อ่านไฟล์ dotenv ซ้ำเพื่อไม่ฝัง secrets ลง runtime fallback ต้อง build สำเร็จก่อนเสนอ deploy ซึ่งเจ้าของอนุมัติแล้วในรอบแก้ Cloudflare; ยังติดข้อมูลเชื่อมต่อจริงและ DNS ไม่มีคำสั่ง deploy ใน package scripts รอบนี้

การเตรียม config ไม่ใช่หลักฐานว่า Worker ได้รับการทดสอบหรือเผยแพร่แล้ว การทดสอบ local, Next build และ Worker bundle ต้องรายงานผลแยกกัน เมื่อ dependencies/Docker/พื้นที่ไม่พอให้รายงานสิ่งที่ยังรันไม่ได้ตามจริง

อ้างอิง: [Supabase local config](https://supabase.com/docs/guides/local-development/cli/config), [Supabase local/hosted target resolution](https://supabase.com/docs/guides/local-development/local-and-hosted-projects), [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [OpenNext CLI build](https://opennext.js.org/cloudflare/cli)

ดู [ขั้นตอนและค่าของ release](cloudflare-release.md) สำหรับคำสั่ง Builds ที่ต้องใช้ `--env production` และสถานะ migration ใน [production-migration.md](production-migration.md)
