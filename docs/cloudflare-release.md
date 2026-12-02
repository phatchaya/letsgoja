# Cloudflare release ของ Let's Go Ja

ปลายทางที่เจ้าของอนุมัติให้เผยแพร่: repository `phatchaya/letsgoja`, branch `main`, Cloudflare account `bbd83e5758fe344f363d14faea8dd836`, Worker `letsgoja`, โดเมน `https://letsgoja.com`, Supabase Project Ref `nsuftclahdomrlhfkmmg` ห้ามใช้ config/credential ของ HelloWorld Go หรือสร้าง Worker จากชื่อ local/preview ที่เป็นตัวอย่าง

## Build จาก GitHub

ตั้งค่าใน Worker `letsgoja` → Settings → Builds:

| ค่า | ใช้ |
| --- | --- |
| Repository / production branch | `phatchaya/letsgoja` / `main` |
| Root directory | `/` |
| Build command | `npm run cf:build` |
| Deploy command | `npx wrangler deploy --env production --keep-vars` |
| Node | `.node-version` เลือก 24 |

Build variables ต้องมี `APP_ENV=production`, `NEXT_PUBLIC_APP_URL=https://letsgoja.com`, `NEXT_PUBLIC_SUPABASE_URL=https://nsuftclahdomrlhfkmmg.supabase.co`, `SUPABASE_PROJECT_REF=nsuftclahdomrlhfkmmg`, publishable key ของโปรเจกต์นี้, `LINE_MODE=disabled`, `PAYMENTS_MODE=simulated` ตัวตรวจ config ต้องการ `DATABASE_URL` และ `SESSION_SECRET` ด้วย จึงเก็บสองค่านี้เป็น build secrets ไม่เก็บใน Git และไม่พิมพ์ออก log ขั้นตอน OpenNext ที่แก้แล้วไม่ฝังค่าเหล่านี้ใน env fallback ของ bundle

## Runtime ของ Worker

Production vars ใน `wrangler.jsonc` ระบุปลายทางไว้แล้ว ต้องเพิ่ม `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` และตั้ง `DATABASE_URL` / `SESSION_SECRET` เป็น secrets ของ Worker แยกจาก Build variables ค่า build และ runtime ต้องเป็น environment เดียวกัน ใช้ `--keep-vars` เพื่อเก็บ vars ที่ตั้งผ่าน Dashboard

`workers_dev=false` และ `preview_urls=false` จึงต้องตรวจว่าโดเมน `letsgoja.com` ผูกกับ Worker นี้แล้วก่อนเผยแพร่ ห้ามใช้ `www` หรือ workers.dev เพื่อทดสอบล็อกอินแทนโดเมนหลัก เพราะระบบตรวจ Origin ให้ตรง `NEXT_PUBLIC_APP_URL`

## ตรวจ release

1. ตรวจ Production config และ PostgreSQL แบบ read-only: ต้องเป็น ref `nsuftclahdomrlhfkmmg`, เชื่อมต่อ TLS และเห็น `app_migrations` version ที่ตรวจแล้ว
2. รัน unit / integration / TypeScript และสร้าง OpenNext bundle ด้วย environment ที่เลือกชัดเจน
3. ตรวจ env fallback และ public assets ว่าไม่มี secret หรือค่า local ปะปน
4. ตรวจ secret ที่จะ commit, remote `main` และรักษาประวัติเดิม ห้าม force push
5. Deploy เฉพาะ `--env production` ใน account ที่ระบุ ตรวจ URL หลักและเรียก API ซ้ำหลาย request รวมถึง login/logout

ฐาน Production ยังไม่มีโรงแรม ข้อเสนอ หรือบัญชีทดลอง ห้ามรัน local seed ที่มีบัญชีรหัสผ่านร่วมลง Production การทดสอบซื้อขายในเครื่องยังใช้ Supabase local เดิม การเพิ่มข้อมูลหรือบัญชีสำหรับเว็บจริงต้องใช้ข้อมูลของเจ้าของและสิทธิ์ที่กำหนดชัดเจน

อ้างอิง: [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/), [Build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/), [OpenNext environment variables](https://opennext.js.org/cloudflare/howtos/env-vars)

## ผลตรวจรอบแก้ Cloudflare

- Next.js + OpenNext production build ผ่าน โดยใช้ค่าฝั่ง server สำหรับ build ที่เป็น sentinel และไม่เชื่อมฐาน Production จึงยังไม่ใช่หลักฐานการเชื่อมต่อ PostgreSQL จริง
- regression ด้าน env/artifact 5 ข้อ และวงจร PostgreSQL connection บน Workers 4 ข้อ ผ่าน
- ตรวจ artifact 1,552 ไฟล์: ไม่พบค่าลับจาก env, ค่า local ที่เลือกตรวจ หรือ sentinel ฝังอยู่ ไม่พบไฟล์ dotenv และ fallback ทั้ง 3 ชุดว่าง
- Wrangler production dry-run ผ่าน: gzip ประมาณ 1.1 MiB; ยังไม่ upload/deploy
- Publishable key ตั้งไว้ใน env Production ที่ Git ข้ามแล้ว ส่วน DATABASE_URL บนดิสก์ยังว่าง และ isolated Wrangler OAuth ยังไม่บันทึกสำเร็จ
- DNS สาธารณะของ letsgoja.com ตอบ NXDOMAIN สำหรับ NS ณ รอบตรวจ จึงยังเปิดโดเมนไม่ได้ ต้องตรวจการจดโดเมน/nameserver ก่อนผูกกับ Worker

Build ที่ล้มในภาพเวลา 14:46 น. เกิดก่อน commit แรกเวลา 16:10 น. จึงเป็นไปได้ว่า clone ล้มเพราะ repository ยังไม่มี branch/code ตอนนั้น ปัจจุบันตรวจ main บน GitHub ได้แล้ว ไม่จำเป็นต้องถอนสิทธิ์ GitHub App ที่อาจกระทบโปรเจกต์อื่นก่อนมีหลักฐานว่าการติดตั้งเสีย
