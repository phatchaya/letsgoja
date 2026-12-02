# Environment และการเตรียม Cloudflare

`APP_ENV=local|preview|production` เป็นตัวเลือกชุดข้อมูลโดยตรง ส่วน `NODE_ENV` เป็นโหมดคอมไพล์ของ Next.js จึงใช้ `APP_ENV=preview NODE_ENV=production` ได้ ค่า frontend `NEXT_PUBLIC_APP_URL` แยกจาก `NEXT_PUBLIC_SUPABASE_URL` และ `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; `DATABASE_URL` และ `SESSION_SECRET` ใช้เฉพาะ server ห้ามใส่ prefix `NEXT_PUBLIC_`

| Environment | Frontend | Supabase | สถานะ |
| --- | --- | --- | --- |
| local | `http://localhost:3001` หรือพอร์ตถัดไปที่ว่าง | API `127.0.0.1:55421`, PostgreSQL `127.0.0.1:55422`, Studio `localhost:55423` | โปรเจกต์ CLI `letsgoja` ใน workspace นี้ |
| preview | รอ URL แยก | รอโปรเจกต์และ publishable key แยก | ไม่เติมด้วย production; ขาดค่าแล้วหยุดเฉพาะคำสั่ง preview |
| production | `https://letsgoja.helloworld-go-official.workers.dev` ชั่วคราวตามอนุมัติ | `https://nsuftclahdomrlhfkmmg.supabase.co` | เผยแพร่แล้ว; API และซื้อขายจำลองครบเส้นทางผ่าน; letsgoja.com รอ DNS |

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

Preview ยังรอ URL, Supabase project/publishable key, runtime secrets และ Hyperdrive ของตนเอง ห้ามใช้ทรัพยากร Production แทน เตรียม `.env.preview.build` ที่ถูก gitignore ให้มีค่าสาธารณะของ preview และค่าฝั่ง server แบบ build sentinel ซึ่งยังผ่าน guard ของโปรเจกต์ preview ก่อน build ระบุไฟล์อย่างชัดเจน:

```bash
node --env-file=.env.preview.build scripts/run-next.mjs build
node --env-file=.env.preview.build scripts/cloudflare-build.mjs
```

ถ้ารัน `APP_ENV=preview npm run build` โดยยังไม่เติมค่าจะหยุดก่อน Next เริ่มคอมไพล์ local ยังทำงานได้ตามเดิม Guard ปฏิเสธ production ref ทั้งใน API URL, direct database host และ pooler username `postgres.<project-ref>` รวมถึง `SUPABASE_PROJECT_REF` และปฏิเสธ app host ของ Production ทั้ง `letsgoja.com` และ Worker URL ชั่วคราว การตรวจ environment ทำก่อนเปิด connection หรืออ่าน binding; preview API กับ database ต้องเป็นโปรเจกต์เดียวกันที่แยกจาก production

## Session, LINE และการชำระ

แอปใช้ session cookie ของแอปเองและรหัสผ่าน scrypt ไม่ได้ใช้ Supabase Auth ดังนั้น Auth Site URL/redirect list ใน Supabase ไม่ใช่ค่า frontend และไม่เป็นตัวเลือก environment `auth.site_url` ใน local config จึงไม่ถูกนำมาใช้ล็อกอินของแอป

`LINE_MODE=mock` อนุญาตเฉพาะ APP_ENV local รวมถึง local tests; preview และ production ใช้ `disabled` จนมี channel จริง ถ้าตั้ง `real` ต้องมี `LINE_PROVIDER_ID`, `LINE_LOGIN_CHANNEL_ID` และ `LINE_LIFF_ID` ที่ตรง environment เดียวกัน Backend ใช้ provider + verified subject เพื่อผูกตัวตน LIFF ID ไม่ใช่ proof การล็อกอิน รอบนี้ `PAYMENTS_MODE=simulated` เท่านั้น

## Cloudflare Production ที่ยืนยันแล้ว

ใช้ OpenNext + `nodejs_compat`, bundle `.open-next/worker.js`, asset binding `ASSETS` และ `WORKER_SELF_REFERENCE` ที่ชี้ Worker `letsgoja` ใน account `bbd83e5758fe344f363d14faea8dd836` OAuth ของ workspace นี้สำเร็จแล้ว และยังปิด Cloudflare Builds ไว้ ชื่อ `letsgoja-local-build` ใช้เฉพาะ build ในเครื่อง; `letsgoja-preview` ยังไม่ยืนยัน ห้ามสร้าง Worker ใหม่จากชื่อตัวอย่างหรือใช้ config ของโปรเจกต์อื่น

Production ใช้ `APP_ENV=production` และ `NEXT_PUBLIC_APP_URL=https://letsgoja.helloworld-go-official.workers.dev` ตามอนุมัติชั่วคราว `workers_dev=true` เฉพาะ production, `preview_urls=false` โดเมน `https://letsgoja.com` ยังรอ DNS Guard อนุญาตเพียงสอง origin นี้สำหรับ Production; ไม่อนุญาต Worker ข้างเคียงหรือ account อื่น การล็อกอินและ CSRF ตรวจ Origin ให้ตรงกับ URL ที่เลือก เมื่อย้ายโดเมนต้อง build และตั้ง runtime URL ให้ตรงกันอีกครั้ง

Workers อ่าน `LETSGOJA_DB` จาก OpenNext request context เท่านั้น โดยชี้ Hyperdrive `letsgoja-postgres` ID `8460a0617ec34fe698881512a619f675` ต้นทางเป็น Supabase ของโปรเจกต์นี้ ใช้ `verify-full` กับ public Supabase CA, ปิด query cache และกำหนด origin connection limit 10 หากไม่มี binding จะหยุดโดยไม่ fallback ไป direct database และไม่ใช้ socket ข้าม request ส่วน Node ใช้ direct PostgreSQL พร้อม CA และตรวจ certificate/hostname; local ไม่ใช้ TLS

`.env.production` และ runtime secrets ของ Worker ตั้งครบแล้ว ตรวจ PostgreSQL แบบ read-only ผ่าน TLS และอ่านได้ 21 ตาราง workerd ในเครื่องและ API บน URL จริงได้ 200 สามครั้งต่อเนื่อง เผยแพร่ version `5ba49437-59c1-4974-a155-053ae5f5a4f3` และทดสอบ login/logout, ซื้อขายจำลอง, ledger และการแย่งใบสุดท้ายผ่านแล้ว หน้าเว็บใช้ client-only wrapper เพื่อลด CPU ระหว่าง SSR ตรวจ HTML 6 เส้นทางและ RSC ได้ 200 ดูหลักฐานในคู่มือ release

แยก build ของ preview/production เพราะ `NEXT_PUBLIC_*` ถูกฝังตอน build ใช้ไฟล์ build ที่มีค่าสาธารณะและ `DATABASE_URL`/`SESSION_SECRET` แบบ sentinel แทนค่าลับจริง ตาม [คู่มือ release](cloudflare-release.md) ตัวเปิด OpenNext ปิด env extractor ที่อ่าน dotenv ซ้ำ จากนั้นลบสำเนา dotenv ใน artifact และยืนยัน fallback ว่าง `npm run cf:build` ทำเฉพาะ build/ตรวจ artifact ไม่ login, migrate หรือ deploy

Production มี DEMO 8 บัญชี, 10 โรงแรม, 24 ประกาศ และวอยเชอร์เริ่มต้น 49 ใบจากสคริปต์เฉพาะที่อนุมัติ รันซ้ำสองครั้งแล้วไม่สร้างรายการซ้ำ บัญชีแยกจาก local และข้อมูลเข้าถึงสุ่มแยกแต่ละบัญชี เก็บไว้ที่ `.wrangler/production-test-accounts.json` สิทธิ์ `0600` ไม่เข้า Git ข้อมูล DEMO ไม่ให้สิทธิเข้าพักจริง; `PAYMENTS_MODE=simulated` และ `LINE_MODE=disabled` ยังคงเดิม

อ้างอิง: [Supabase local config](https://supabase.com/docs/guides/local-development/cli/config), [Supabase local/hosted target resolution](https://supabase.com/docs/guides/local-development/local-and-hosted-projects), [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [OpenNext CLI build](https://opennext.js.org/cloudflare/cli)

ดู [ขั้นตอนและค่าของ release](cloudflare-release.md) สำหรับ build ด้วย sentinel, deploy แบบระบุ `--env production` และผลเผยแพร่รอบสุดท้าย; ดู migration/DEMO ใน [production-migration.md](production-migration.md)
