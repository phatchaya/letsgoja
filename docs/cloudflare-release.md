# Cloudflare release ของ Let's Go Ja

วันที่ 8 ธันวาคม 2569 ซ่อนช่องเครดิตเจ้าของรีวิวและแหล่งที่มาวอยเชอร์จากฟอร์มประกาศและโปรไฟล์พาร์ตเนอร์ นำส่วนราคาในตลาดที่เงื่อนไขใกล้กันออกจากหน้าแก้ไขประกาศ และหยุดเรียก API เปรียบเทียบราคาในหน้าผู้ลงขาย โดยคงค่าที่มีอยู่และส่งต่อเมื่อบันทึกข้อมูล เผยแพร่ Worker `letsgoja` รุ่น `1445c708-fb64-40fc-93de-24c2be45c2db` ตรวจ `npm run typecheck` และ Cloudflare production bundle ผ่าน หน้า `https://letsgoja.app/` และ `/api/state` ตอบ HTTP 200 หลัง deploy

วันที่ 8 ธันวาคม 2569 เปิดให้เอเจนซี่เจ้าของประกาศส่งมอบ E-Voucher แบบ manual หลังยืนยันรับชำระ โดย API คลังและการจัดสรรจำกัดสิทธิ์ไว้ที่เจ้าของร้านของออเดอร์หรือแอดมิน การเลือก serial ยังล็อกและตรวจจำนวน/สถานะใน transaction เดียว พร้อมบันทึกผู้ส่งและแจ้งผู้ซื้อ เผยแพร่ Worker `letsgoja` รุ่น `de6e22c0-cbc9-4130-abe7-aa8be5df83cc` ตรวจ TypeScript, Cloudflare production bundle และ HTTP read-only `/` กับ `/api/state` ผ่าน (200, environment `production`, 0 public stores) โดยไม่ส่งวอยเชอร์หรือสร้างออเดอร์ระหว่างตรวจ

วันที่ 8 ธันวาคม 2569 ปรับขั้นตอนซื้อใน Production ให้ทุกออเดอร์ใหม่ (E-Voucher, ฉบับกระดาษ และรายการ DEMO) ใช้การโอนเข้าบัญชีกสิกรไทยและแนบสลิป รวมถึงออเดอร์เก่าที่ยัง reserved ให้เปิดหน้าบัญชี/แนบสลิปได้โดยอัปเดต `payment_method` เป็น `bank_transfer` ตอนรับสลิป ปิดหน้าและป้ายชำระจำลองบน Production และแก้ข้อความที่อธิบาย escrow ให้ระบุขั้นตอนโอนจริง โดยคงการชำระจำลองไว้เฉพาะ local/preview เผยแพร่ Worker `letsgoja` รุ่น `8adf5f08-27eb-4c93-892a-6888a905d1e9` ตรวจ `npm run typecheck`, `npm test` (126/126), `npm run build`, Cloudflare production bundle และ smoke HTTP read-only บน `https://letsgoja.app/` กับ `/api/state` ผ่าน (200, environment `production`, 0 public stores, 26 offers) ไม่มีการสร้างออเดอร์หรือแนบสลิปเงินจริงระหว่างตรวจ

วันที่ 8 ธันวาคม 2569 เผยแพร่ระบบซ่อนชื่อพาร์ตเนอร์จากหน้าผู้ซื้อ รูปห้องพักในแค็ตตาล็อก ศูนย์พาร์ตเนอร์เฉพาะเอเจนซี่ที่อนุมัติ การบังคับเลข No. รายใบที่เข้ารหัส การให้แอดมินเลือกเลข No. ส่งมอบ E-Voucher (`202612070001_manual_voucher_allocation.sql`) และระบบค้นหาคลังวอยเชอร์พร้อมประวัติส่งมอบบน Worker `letsgoja` เวอร์ชัน `19fd4336-4307-42c0-abe6-7783f4a843ee` ที่ `https://letsgoja.app` ตั้งค่า `VOUCHER_SERIAL_ENCRYPTION_KEY` ใน runtime secrets เรียบร้อย ตรวจ `scripts/test-web-pages.mjs` ผ่าน 10/10 รายการ `/api/state` และ `/api/pricing` ตอบ HTTP 200 โดย `stores` สาธารณะเป็น 0 และไม่มีฟิลด์ตัวตนผู้ขายรั่วไหล และ `/api/admin/voucher-stock` ปฏิเสธคำขอที่ไม่ได้รับอนุญาตด้วย HTTP 401

วันที่ 5 ธันวาคม 2569 เผยแพร่เพดานขนาดรูปวอยเชอร์ 20 MB ต่อภาพบน Worker `letsgoja` เวอร์ชัน `6c6a3ca8-a8c2-4c29-988e-1ebd0d40ed99` ตรวจบนเว็บจริงแล้วว่าฟอร์มผู้ขายและ API รับไฟล์ PNG ขนาด 20 MB พอดีและปฏิเสธเมื่อเกิน 1 ไบต์ ลบไฟล์ DEMO ที่ใช้ทดสอบออกจาก R2 แล้ว

วันที่ 5 ธันวาคม 2569 เผยแพร่ฟีเจอร์แนบไฟล์วอยเชอร์จริงในศูนย์ผู้ขายบน Worker `letsgoja` เวอร์ชัน `521e81ed-86ee-408b-8cf5-2bd1aa350654` ตรวจบน `https://letsgoja.app` ด้วยประกาศ DEMO ที่แจ้ง 5 ใบ ระบบปฏิเสธการบันทึกด้วย 4 ไฟล์ บันทึกด้วย 5 ไฟล์ และปฏิเสธไฟล์ที่ 6 เจ้าของร้านกับแอดมินดาวน์โหลดได้ ส่วนผู้ซื้อและผู้ไม่เข้าสู่ระบบเข้าไม่ถึงไฟล์ วอยเชอร์ยังใช้ขั้นตอนส่งมอบเดิมเพราะระบบชำระเงินเป็นแบบจำลอง

ตรวจฟอร์มผู้ขายใน Chrome ว่าแสดง 5/5 และปฏิเสธการเลือกครั้งเดียว 6 ไฟล์ ตรวจว่ารูปรีวิวแสดงในหน้าผู้ซื้อหลังแอดมินอนุมัติ แล้วพักประกาศ DEMO ชุดทดสอบหน่วยผ่าน 115 รายการ ชุดฐานข้อมูลผ่าน 13 รายการ และ Production build ผ่าน

วันที่ 3 ธันวาคม 2569 เวลา 00.22 น. Cloudflare เปิดใช้ฟีเจอร์กรอกข้อมูลจากรูปวอยเชอร์ในศูนย์ผู้ขายบน Worker `letsgoja` ที่ `https://letsgoja.app/merchant` เวอร์ชัน `8b09b329-9aae-4b3c-b60f-3b1c0cffab71` รับทราฟฟิก 100% ตรวจหน้าเว็บและ RSC ผ่าน 10 รายการ และไฟล์ตัวอ่านรูปกับโมเดลทั้งสองภาษาตรงกับชุดเผยแพร่ทุกไฟล์

ทดสอบกับผู้ขาย DEMO บนเว็บจริงใน Chrome ที่ 390 และ 1440 พิกเซล รูปตัวอย่างจำลองเติมชื่อโรงแรม ห้อง วันที่ เงื่อนไข และอีเมลจองได้ ช่องราคาและจำนวนใบเปิดให้ผู้ขายกรอกเอง การเลือกรูปใหม่รักษาค่าที่แก้ไว้จนกว่าจะยืนยัน ไม่พบการส่งรูปหรือข้อมูลระบุตัวผู้รับระหว่างอ่านรูป การทดสอบจบที่แบบร่างก่อนส่งตรวจ

วันที่ 2 ธันวาคม 2569 เวลา 23.36 น. Cloudflare เปิดใช้ Ticket Sunrise บน Worker `letsgoja` ที่ `https://letsgoja.app` เวอร์ชัน `96d512c3-dae5-4c1f-a696-d6c46f3e92c6` รับทราฟฟิก 100% ตรวจหน้า HTML, CSS, JavaScript และ RSC บนโดเมนจริงผ่านทั้ง 10 รายการ

Chrome ที่ความกว้าง 390 และ 1440 พิกเซลแสดงโรงแรม 10 แห่ง เปิดหน้า checkout หลังเข้าสู่ระบบด้วยบัญชีผู้ซื้อ DEMO และออกจากระบบได้ สีปุ่มหลักและไฟล์โลโก้ favicon กับไอคอนมือถือบนเว็บจริงตรงกับชุด Ticket Sunrise การตรวจรอบนี้สิ้นสุดก่อนส่งคำสั่งซื้อ

รุ่นก่อนหน้าใช้ `https://letsgoja.app` บน Worker `letsgoja` รุ่น `d03e48f7-60d2-4d3d-be04-d2262673fc69` ตรวจหลังเผยแพร่วันที่ 2 ธันวาคม 2569 ผ่านทั้ง 10 รายการสำหรับหน้าเว็บและไฟล์ประกอบ Chrome แสดงโรงแรม 10 แห่ง และลิงก์ workers.dev เดิมพาไปที่เส้นทางเดิมบนโดเมนใหม่พร้อม query และ fragment ทดสอบล็อกอินด้วยบัญชีผู้ซื้อ DEMO อ่านสถานะผู้ซื้อ และออกจากระบบบนโดเมนใหม่ผ่านแล้ว

ปลายทางที่เจ้าของอนุมัติ: repository `phatchaya/letsgoja`, branch `main`, Cloudflare account `bbd83e5758fe344f363d14faea8dd836`, Worker `letsgoja`, Supabase Project Ref `nsuftclahdomrlhfkmmg` ใช้ OAuth ของ workspace นี้ที่ล็อกอินสำเร็จและยืนยัน account แล้ว ไม่ใช้ config ของ HelloWorld Go หรือสร้าง Worker จากชื่อ local/preview ที่เป็นตัวอย่าง

โดเมนหลักคือ `https://letsgoja.app` เจ้าของผูก Custom Domain กับ Worker `letsgoja` ใน Production ผ่าน Cloudflare Dashboard แล้ว แอปใช้ `APP_ENV=production` และฐาน Production เดิม ส่วน Preview ยังรอ URL, Supabase และ Hyperdrive แยก การเผยแพร่ครั้งก่อนบันทึกว่า Cloudflare Builds ปิดไว้ รุ่น Ticket Sunrise เผยแพร่ผ่าน Wrangler โดยตรง สิทธิ์ปัจจุบันอ่านสถานะ Builds API ไม่ได้ (HTTP 403)

## Build และ deploy ด้วย CLI

ใช้ Node.js 24 ตาม `.node-version` สร้าง `.env.production.build` ที่ถูก Git ข้ามสำหรับค่าต่อไปนี้ โดยไม่คัดลอก private runtime secrets มาใช้ใน build:

| ตัวแปรสำหรับ build | ค่า |
| --- | --- |
| `APP_ENV` | `production` |
| `NEXT_PUBLIC_APP_URL` | `https://letsgoja.app` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://nsuftclahdomrlhfkmmg.supabase.co` |
| `SUPABASE_PROJECT_REF` | `nsuftclahdomrlhfkmmg` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key ของโปรเจกต์นี้ |
| `DATABASE_URL` | `postgresql://postgres.nsuftclahdomrlhfkmmg:build-sentinel@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres` |
| `SESSION_SECRET` | `letsgoja-build-sentinel-not-a-runtime-secret` |
| `LINE_MODE` | `disabled` |
| `PAYMENTS_MODE` | `simulated` |

ค่า sentinel ใช้ให้ตัวตรวจ environment ผ่านโดยคง project ref ที่ถูกต้องเท่านั้น Build ไม่เชื่อมฐาน Production และค่าเหล่านี้ไม่ใช่ runtime secrets:

```bash
node --env-file=.env.production.build scripts/cloudflare-build.mjs
```

คำสั่งนี้เรียก OpenNext โดยเลือก `--env production` จาก `APP_ENV` ตรวจ bundle และไม่ deploy หากส่ง environment ที่เตรียมไว้ผ่าน shell โดยตรง ใช้ `npm run cf:build` ได้เช่นกัน เมื่อ artifact ผ่านและ runtime secrets/binding ครบแล้ว ใช้ Wrangler session ของ workspace นี้เผยแพร่เฉพาะ Worker ที่ระบุ:

```bash
env -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_API_KEY -u CLOUDFLARE_EMAIL \
  XDG_CONFIG_HOME="$PWD/.wrangler/cli" CLOUDFLARE_AUTH_PROFILE=letsgoja-project \
  WRANGLER_SEND_METRICS=false npx wrangler deploy --env production --keep-vars
```

`--keep-vars` รักษา vars ที่ตั้งผ่าน Dashboard โดยเฉพาะ publishable key ทั้ง config และ CLI ต้องยืนยัน account/Worker ข้างต้นเสมอ ไม่เปิด Builds หรือเปลี่ยน DNS เพื่อรันขั้นตอนนี้

## Runtime ของ Worker

Production config ใน `wrangler.jsonc` มี `APP_ENV=production`, โดเมนหลักข้างต้น, API/ref ของ Production, `LINE_MODE=disabled`, `PAYMENTS_MODE=simulated`, `ASSETS` และ `WORKER_SELF_REFERENCE` ที่ชี้ `letsgoja` ตั้ง publishable key พร้อม `DATABASE_URL`/`SESSION_SECRET` จริงใน runtime ของ Worker แยกจาก build

| Hyperdrive ที่สร้างและตรวจแล้ว | ค่า |
| --- | --- |
| ชื่อ | `letsgoja-postgres` |
| ID | `8460a0617ec34fe698881512a619f675` |
| Worker binding | `LETSGOJA_DB` |
| ต้นทาง | Supabase `nsuftclahdomrlhfkmmg` |
| Origin TLS | `verify-full` พร้อม public Supabase CA |
| Query cache | ปิด |
| Origin connection limit | 10 |

Workers อ่าน connection string จาก `getCloudflareContext().env.LETSGOJA_DB` ภายใน request เท่านั้น หลังตรวจ environment/project ผ่านแล้ว หากไม่มี binding จะหยุดโดยไม่ใช้ direct fallback แต่ละ operation มี pool ของตนเองและ transaction ใช้ connection เดียวจน commit/rollback ส่วน Node ใช้ direct PostgreSQL พร้อม CA และตรวจ certificate/hostname

Production ตรวจ Origin ของการล็อกอินและคำสั่งซื้อขายกับ `https://letsgoja.app` ตั้ง `NEXT_PUBLIC_APP_URL` ทั้งในไฟล์ build และ runtime ให้ตรงกัน แล้ว build bundle ใหม่ ผู้ใช้เข้าสู่ระบบใหม่บนโดเมนหลักเพื่อรับคุกกี้ session สำหรับ host นี้

## ผลตรวจที่ยืนยันแล้วก่อนเผยแพร่

- OAuth ของ workspace นี้สำเร็จและยืนยัน account ของ `letsgoja` แล้ว
- Production PostgreSQL แบบ read-only เชื่อม TLS ที่ตรวจ CA/hostname สำเร็จและอ่านได้ 21 ตาราง
- workerd ในเครื่องพอร์ต 3002 ผ่าน remote Hyperdrive เรียก `/api/state` ได้ 200 สามครั้งต่อเนื่องโดยไม่มี errors และชี้ Production ที่กำหนด
- OpenNext build ใช้ server sentinels ปิด env extractor ที่อ่าน dotenv ซ้ำ ลบสำเนา dotenv ใน artifact และยืนยัน runtime fallback ทั้งสามชุดว่าง การตรวจผิดพลาดทำให้ build หยุด
- Unit regression ครอบคลุม environment isolation, exact app origins, TLS options, Hyperdrive binding, pool lifecycle/idle error race และข้อมูล DEMO ผลชุดเต็มรอบสุดท้ายจะบันทึกพร้อม release

## ข้อมูล DEMO และการตรวจหลัง deploy

Production seed เฉพาะที่อนุมัติรันสำเร็จสองครั้งแบบ idempotent: 8 บัญชีแยกจาก local, 10 โรงแรม, 24 ประกาศ และวอยเชอร์เริ่มต้น 49 ใบ ใช้ DEMO IDs และระบุว่าไม่ให้สิทธิเข้าพักจริง ข้อมูลเข้าถึงถูกสุ่มแยกแต่ละบัญชีและเก็บเฉพาะ `.wrangler/production-test-accounts.json` สิทธิ์ `0600` ไม่เข้า Git ห้ามใช้ local seed กับ Production

หลัง deploy ให้ตรวจหน้าเว็บและ `/api/state` ผ่าน `https://letsgoja.app` ตรวจว่า HTTPS ใช้งานได้และ `config.appUrl` ใน `/api/state` เป็น `https://letsgoja.app` โดย `config.appEnv` เป็น `production` พร้อมข้อมูล DEMO และไม่มี runtime errors จากนั้นทดสอบ login/logout, Secure HttpOnly cookie, CSRF และการซื้อขายจำลองผ่าน `scripts/test-web-demo.ts` ที่ต้องยืนยันการทดสอบอย่างชัดเจน จำนวนวอยเชอร์ว่างอาจเปลี่ยนหลังธุรกรรมจำลอง บันทึก deployment/version, URL และผล HTTP จริงในเอกสารนี้ก่อนอ้างว่าเผยแพร่สำเร็จ

## ประวัติการเผยแพร่บน workers.dev วันที่ 2 ธันวาคม 2569

- Worker `letsgoja` version `5ba49437-59c1-4974-a155-053ae5f5a4f3` เผยแพร่และตรวจผ่าน `https://letsgoja.helloworld-go-official.workers.dev` ในรอบนี้
- Unit tests 85/85 ผ่าน ไม่มีข้อข้าม; OpenNext production build ผ่าน; ตรวจ artifact ของรุ่นนั้น 1,553 ไฟล์ไม่พบค่าลับหรือ dotenv และ env fallback ทั้งสามชุดว่าง
- `/api/state` บนเว็บจริงตอบ 200 สามครั้งต่อเนื่อง เห็น 10 โรงแรมและ 24 ประกาศใน environment production
- HTTP smoke ค้นหาและเทียบ 5 ร้าน, ล็อกอินผู้ซื้อสองคน/ผู้ขาย/แอดมินด้วย Secure HttpOnly SameSite cookie, ชำระจำลอง ส่งวอยเชอร์ส่วนตัว และยืนยันรับผ่าน
- ราคาขาย 299,000 สตางค์: ledger มี hold 299,000, fee 29,900 และ payout 269,100 อย่างละหนึ่งรายการ ผู้ซื้อรายอื่นเข้าวอยเชอร์ไม่ได้ และ public snapshot ไม่มีข้อมูลส่วนตัว
- ผู้ซื้อสอง session จองใบสุดท้ายพร้อมกัน: หนึ่งคน HTTP 200 อีกคน HTTP 409 ยกเลิก reservation ของการทดสอบแล้วและคืนจำนวนว่างเป็น 1
- คำสั่งทดสอบเฉพาะข้อมูล DEMO ที่ได้รับอนุมัติ: `node --env-file=.env.production --import tsx scripts/test-web-demo.ts --confirm-production-web-demo-test` ไม่มี migration หรือข้อมูล local ถูกนำลง Production

การตรวจ HTML หลัง deploy ครั้งแรกพบ HTTP 503 / error 1102 แม้ API ผ่าน: live log ยืนยัน `exceededCpu` ที่ 10 ms ระหว่าง render หน้าเว็บ จึงแยก Marketplace ผ่าน client wrapper `next/dynamic` ที่ `ssr:false` โดยไม่เปลี่ยน API หรือ routing และไม่อัปเกรดแพ็กเกจ หลัง rebuild/deploy ตรวจ `/`, `/hotels`, `/login`, `/hotels/webdemo-movenpick`, `/offers/webdemo-movenpick-1`, `/orders/read-only-smoke` ได้ HTML 200 สองรอบ และ RSC ได้ `text/x-component` 200 คำขอ RSC มี canonical redirect ภายใน origin เดิมก่อนตอบสำเร็จ ชุด unit และซื้อขายจำลองรันซ้ำบนรุ่นแก้ไขผ่านทั้งหมด

รัน `node scripts/test-web-pages.mjs` เพื่อตรวจ HTTP ของหน้าเว็บ/ไฟล์ CSS/JS แบบ read-only ผลบนรุ่นนั้นผ่าน 10/10 checks ไม่มีข้อผิดพลาด รอบนี้ยังไม่มีผล visual QA หรือ screenshot บนเบราเซอร์ เนื่องจากคำสั่งเปิดเบราเซอร์ไม่ได้รับอนุญาต การตรวจ HTML ไม่ใช่การตรวจ hydration หรือหน้าจอจริง

Build ที่ล้มในภาพเป็นประวัติเดิมก่อน repository มี commit แรก การเผยแพร่รอบนี้ใช้ bundle ที่ build และตรวจในเครื่องผ่าน CLI สำเร็จ ไม่เปิด Auto Builds

อ้างอิง: [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/), [OpenNext bindings](https://opennext.js.org/cloudflare/bindings), [Hyperdrive กับ node-postgres](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/), [OpenNext environment variables](https://opennext.js.org/cloudflare/howtos/env-vars)
