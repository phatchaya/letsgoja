import { test, expect, type Page } from '@playwright/test';
const password = 'LetsGoJa!2026';
async function login(page: Page, email: string) { await page.goto('/login'); await page.getByLabel('อีเมล', { exact: true }).fill(email); await page.getByLabel('รหัสผ่าน', { exact: true }).fill(password); await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click(); await expect(page).toHaveURL(/\/hotels$/); }
test('buyer and seller complete digital and paper delivery in separate sessions; LINE opens the same private orders', async ({ browser, baseURL }) => {
    const buyerContext = await browser.newContext({ baseURL }), sellerContext = await browser.newContext({ baseURL }), foreignContext = await browser.newContext({ baseURL });
    const buyer = await buyerContext.newPage(), seller = await sellerContext.newPage(), foreign = await foreignContext.newPage();
    const appErrors: string[] = [];
    for (const page of [buyer, seller, foreign])
        page.on('pageerror', err => appErrors.push(err.message));
    await login(seller, 'seller@letsgoja.test');
    const sellerState = await (await seller.request.get('/api/state')).json();
    const store = sellerState.stores.find((s: any) => s.ownerId === sellerState.me.id);
    const digital = sellerState.offers.find((o: any) => o.storeId === store.id && o.type === 'digital' && o.available > 0 && o.status === 'approved'), paper = sellerState.offers.find((o: any) => o.storeId === store.id && o.type === 'paper' && o.available > 0 && o.status === 'approved');
    expect(digital).toBeTruthy();
    expect(paper).toBeTruthy();
    await buyer.goto('/offers/' + digital.id);
    await buyer.getByRole('link', { name: 'เลือกซื้อวอยเชอร์', exact: true }).click();
    await expect(buyer).toHaveURL(/\/login\?returnTo=/);
    await buyer.getByLabel('อีเมล', { exact: true }).fill('buyer@letsgoja.test');
    await buyer.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
    await buyer.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await expect(buyer).toHaveURL(new RegExp('/checkout/' + digital.id + '$'));
    expect(new URL(buyer.url()).origin).toBe(baseURL);
    const orderIds: string[] = [];
    for (const offer of [digital, paper]) {
        if (offer.type === 'paper')
            await buyer.goto('/checkout/' + offer.id);
        await buyer.getByLabel('จำนวนใบ', { exact: true }).fill('1');
        if (offer.type === 'paper')
            await buyer.getByLabel('ที่อยู่จัดส่งต้นฉบับกระดาษ').fill('99 ถนนทดสอบ แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10000');
        await buyer.getByRole('checkbox').check();
        await buyer.getByRole('button', { name: 'สร้างคำสั่งซื้อและไปชำระจำลอง' }).click();
        await expect(buyer).toHaveURL(/\/orders\/LGJ-/);
        const orderId = buyer.url().split('/').at(-1)!;
        orderIds.push(orderId);
        await buyer.getByRole('button', { name: 'ชำระเงินจำลองสำเร็จ', exact: true }).click();
        await expect(buyer.getByRole('heading', { name: 'ชำระแล้ว · รอร้านส่งมอบ', exact: true })).toBeVisible();
        await seller.goto('/merchant');
        await expect(seller.getByText('#' + orderId, { exact: true })).toBeVisible();
        await seller.goto('/orders/' + orderId);
        if (offer.type === 'digital')
            await seller.getByLabel(/รหัส E-Voucher จำลอง/).fill('DEMO-UI-' + orderId);
        else {
            await seller.getByLabel('บริษัทขนส่ง', { exact: true }).fill('ขนส่งจำลอง');
            await seller.getByLabel('เลขติดตามพัสดุ', { exact: true }).fill('DEMO-TRACK-' + orderId);
        }
        await seller.getByRole('button', { name: offer.type === 'digital' ? 'ยืนยันจัดส่ง E-Voucher' : 'ยืนยันจัดส่งพัสดุ', exact: true }).click();
        await expect(seller.getByRole('heading', { name: 'ร้านจัดส่งแล้ว · โปรดตรวจสอบวอยเชอร์', exact: true })).toBeVisible();
        if(offer.type==='paper'&&process.env.LETSGOJA_TEST_PRIVATE_STORAGE==='1'){
            const proof=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDioAAAAASUVORK5CYII=','base64');
            await seller.getByLabel('รูปหลักฐานจัดส่ง (สูงสุด 20 MB)').setInputFiles({name:'delivery-proof.png',mimeType:'image/png',buffer:proof});
            await seller.getByRole('button',{name:'บันทึกรูปหลักฐาน'}).click();
            await expect(seller.getByRole('link',{name:'ดาวน์โหลดรูปหลักฐานจัดส่ง'})).toBeVisible();
            const response=await buyer.request.get('/api/orders/'+orderId+'/shipment-proof');
            expect(response.status()).toBe(200);
            expect((await response.body()).equals(proof)).toBe(true);
        }
        await buyer.reload();
        await expect(buyer.getByRole('heading', { name: 'ร้านจัดส่งแล้ว · โปรดตรวจสอบวอยเชอร์', exact: true })).toBeVisible();
        if (offer.type === 'digital')
            await expect(buyer.getByText('DEMO-UI-' + orderId, { exact: true })).toBeVisible();
        else
            await expect(buyer.getByText('ขนส่งจำลอง · DEMO-TRACK-' + orderId, { exact: true })).toBeVisible();
        await buyer.getByRole('checkbox', { name: 'ฉันได้รับและตรวจสอบวอยเชอร์ครบแล้ว' }).check();
        await buyer.getByRole('button', { name: 'ยืนยันรับวอยเชอร์', exact: true }).click();
        await expect(buyer.getByRole('heading', { name: 'ยืนยันรับแล้ว · จ่ายยอดสุทธิจำลองให้ร้านแล้ว', exact: true })).toBeVisible();
        await buyer.reload();
        await expect(buyer.getByRole('heading', { name: 'ยืนยันรับแล้ว · จ่ายยอดสุทธิจำลองให้ร้านแล้ว', exact: true })).toBeVisible();
    }
    await buyer.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
    await expect(buyer).toHaveURL(/\/hotels$/);
    await buyer.goto('/orders/' + orderIds[0]);
    await expect(buyer.getByRole('heading', { name: 'เข้าสู่ระบบเพื่อดูข้อมูลของคุณ', exact: true })).toBeVisible();
    await buyer.locator('main').getByRole('link', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await buyer.getByLabel('อีเมล', { exact: true }).fill('buyer@letsgoja.test');
    await buyer.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
    await buyer.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await expect(buyer).toHaveURL(new RegExp('/orders/' + orderIds[0] + '$'));
    await buyer.goto('/profile');
    await buyer.getByLabel('ชื่อที่แสดง', { exact: true }).fill('นักเดินทางทดสอบ');
    await buyer.getByLabel('เบอร์โทรศัพท์').fill('0812345678');
    await buyer.getByRole('button', { name: 'บันทึกโปรไฟล์', exact: true }).click();
    await expect(buyer.getByText('บันทึกโปรไฟล์เรียบร้อยแล้ว', { exact: true })).toBeVisible();
    await buyer.goto('/line?returnTo=%2Fme%2Fvouchers');
    await buyer.getByRole('button', { name: 'ยืนยันตัวตน LINE จำลอง', exact: true }).click();
    await expect.poll(async () => new URL(buyer.url()).pathname === '/me/vouchers' || await buyer.getByRole('checkbox', { name: 'ฉันยืนยันให้เชื่อม LINE นี้กับบัญชีของฉัน' }).isVisible()).toBe(true);
    if (new URL(buyer.url()).pathname !== '/me/vouchers') {
        await buyer.getByRole('checkbox', { name: 'ฉันยืนยันให้เชื่อม LINE นี้กับบัญชีของฉัน' }).check();
        await buyer.getByRole('button', { name: 'ยืนยันการเชื่อมบัญชี', exact: true }).click();
        await expect(buyer).toHaveURL(/\/me\/vouchers$/);
    }
    await buyer.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
    await expect(buyer).toHaveURL(/\/hotels$/);
    await buyer.goto('/line?returnTo=%2Fme%2Fvouchers');
    await buyer.getByRole('button', { name: 'ยืนยันตัวตน LINE จำลอง', exact: true }).click();
    await expect(buyer).toHaveURL(/\/me\/vouchers$/);
    for (const id of orderIds)
        await expect(buyer.getByText('#' + id, { exact: true })).toBeVisible();
    await foreign.goto('/register');
    await foreign.getByLabel('ชื่อที่แสดง', { exact: true }).fill('ผู้ซื้ออีกบัญชี');
    await foreign.getByLabel('อีเมล', { exact: true }).fill(`ui-foreign-${Date.now()}@letsgoja.test`);
    await foreign.getByLabel('รหัสผ่าน', { exact: true }).fill(password);
    await foreign.getByRole('button', { name: 'สมัครสมาชิก', exact: true }).click();
    await expect(foreign).toHaveURL(/\/hotels$/);
    await foreign.goto('/orders/' + orderIds[0]);
    await expect(foreign.getByRole('heading', { name: 'ไม่พบคำสั่งซื้อที่คุณเข้าถึงได้', exact: true })).toBeVisible();
    await expect(foreign.getByText('DEMO-UI-' + orderIds[0], { exact: true })).toHaveCount(0);
    expect(appErrors).toEqual([]);
    await buyerContext.close();
    await sellerContext.close();
    await foreignContext.close();
});
test('Thai search, empty state, browser back and mobile layout', async ({ page }) => { const appErrors: string[] = []; page.on('pageerror', error => appErrors.push(error.message)); await page.goto('/hotels'); await expect(page).toHaveTitle(/Let's Go Ja/); await expect(page.getByRole('heading', { name: 'โรงแรมแนะนำ', exact: true })).toBeVisible(); await expect(page.locator('.hotel-card')).toHaveCount(10); await expect.poll(() => page.locator('.card-photo img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0); await page.screenshot({ path: '/tmp/letsgoja-desktop.png', fullPage: false }); await page.getByLabel('โรงแรมหรือจุดหมายปลายทาง', { exact: true }).fill('เมอเว่นพิค พัทยา'); await page.getByRole('button', { name: 'ค้นหา', exact: true }).click(); await expect(page.locator('.hotel-card')).toHaveCount(1); await page.locator('.card-link').click(); await expect(page).toHaveURL(/\/hotels\/movenpick$/); await expect(page.getByRole('heading', { name: 'ข้อเสนอจากแต่ละร้าน', exact: true })).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(/\/hotels$/); await page.setViewportSize({ width: 390, height: 844 }); await page.getByLabel('โรงแรมหรือจุดหมายปลายทาง', { exact: true }).fill('ไม่มีโรงแรมชื่อนี้123456'); await page.getByRole('button', { name: 'ค้นหา', exact: true }).click(); await expect(page.getByRole('heading', { name: 'ยังไม่พบโรงแรมที่ตรงกับตัวเลือก', exact: true })).toBeVisible(); await page.getByLabel('โรงแรมหรือจุดหมายปลายทาง', { exact: true }).fill(''); await expect(page.locator('.hotel-card')).toHaveCount(10); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: '/tmp/letsgoja-mobile.png', fullPage: false }); await page.goto('/line?returnTo=%2Fcheckout%2Fmovenpick-1');await page.getByLabel('ตัวตน LINE จำลอง').selectOption('line-demo-b');await page.getByRole('button',{name:'ยืนยันตัวตน LINE จำลอง',exact:true}).click();await page.getByRole('link',{name:'เชื่อมบัญชีเดิม · เข้าสู่ระบบ',exact:true}).click();await expect(page).toHaveURL(/\/login\?returnTo=/);expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/line?returnTo=%2Fcheckout%2Fmovenpick-1');expect(appErrors).toEqual([]); });

test('seller manages and resumes a private draft on mobile', async ({page}) => {
 await page.setViewportSize({width:390,height:844});
 await login(page,'seller@letsgoja.test');
 await page.goto('/merchant');
 await page.getByRole('button',{name:'ตั้งราคาและลงขาย',exact:true}).click();
 await expect(page.getByLabel('ค้นหาโรงแรม',{exact:true})).toHaveCount(0);
 await expect(page.getByText('ไม่พบโรงแรมหรือประเภทห้อง',{exact:true})).toHaveCount(0);
 await page.getByLabel('โรงแรม',{exact:true}).fill('A');
 await expect(page.getByRole('option',{name:/Amari/}).first()).toBeVisible();
 await expect(page.getByRole('option',{name:/Mövenpick/})).toHaveCount(0);
 await page.getByLabel('โรงแรม',{exact:true}).fill('Mö');
 await expect(page.getByRole('listbox')).toBeVisible();
 await expect(page.getByRole('option',{name:/Mövenpick/})).toBeVisible();
 await page.getByRole('option',{name:/Mövenpick/}).click();
 await expect(page.getByLabel('โรงแรม',{exact:true})).toHaveValue(/Mövenpick/);
 const room='ห้องทดสอบ '+Date.now();
 await page.getByLabel('รูมไทป์',{exact:true}).fill(room);
 await expect(page.getByRole('heading',{name:'เงื่อนไขการใช้วอยเชอร์'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'ตั้งราคาของคุณ'})).toBeVisible();
 await page.getByRole('button',{name:'บันทึกฉบับร่าง',exact:true}).click();
 const draft=page.locator('.seller-list-cards article').filter({hasText:room});
 await expect(draft).toBeVisible();
 await expect(draft.getByText('ฉบับร่าง',{exact:true})).toBeVisible();
 await draft.getByRole('button',{name:'แก้ไขและส่งตรวจ',exact:true}).click();
 await expect(page.getByLabel('รูมไทป์',{exact:true})).toHaveValue(room);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('agency opens a shop and previews an offer before admin approval', async ({browser,baseURL}) => {
 test.skip(process.env.LETSGOJA_TEST_PRIVATE_STORAGE!=='1','requires the configured local private voucher bucket');
 const ownerContext=await browser.newContext({baseURL}),adminContext=await browser.newContext({baseURL});
 const owner=await ownerContext.newPage(),admin=await adminContext.newPage();
 const suffix=Date.now(),storeName=`ร้านเอเจนซี่ทดสอบ ${suffix}`,terms=`เงื่อนไขทดสอบ UI-${suffix} โทรจองล่วงหน้า 7 วัน ขึ้นอยู่กับห้องว่าง`;
 await owner.goto('/register');await owner.getByLabel('ชื่อที่แสดง',{exact:true}).fill('ผู้ประสานงานทดสอบ');await owner.getByLabel('อีเมล',{exact:true}).fill(`ui-agency-${suffix}@letsgoja.test`);await owner.getByLabel('รหัสผ่าน',{exact:true}).fill(password);await owner.getByRole('button',{name:'สมัครสมาชิก',exact:true}).click();await expect(owner).toHaveURL(/\/hotels$/);
 await owner.goto('/merchant');await owner.getByLabel('ชื่อร้านสาธารณะ').fill(storeName);await owner.getByLabel('ประเภทร้าน',{exact:true}).selectOption('agency');await owner.getByLabel('แนะนำร้าน',{exact:true}).fill('เอเจนซี่ตัวอย่างสำหรับตรวจโฟลว์เปิดร้านและลงขายหลายใบ');await owner.getByLabel('ผู้ประสานงานภายใน (เฉพาะร้านและแอดมิน)',{exact:true}).fill('ผู้ประสานงานทดสอบ');await owner.getByLabel('แหล่งที่มาวอยเชอร์ (เฉพาะร้านและแอดมิน)',{exact:true}).fill('วอยเชอร์จำลองจากโรงแรมสำหรับทดสอบ');await owner.getByRole('button',{name:'ส่งข้อมูลร้านให้แอดมินตรวจสอบ',exact:true}).click();await expect(owner.getByText('ส่งข้อมูลแล้ว กำลังรอแอดมินตรวจสอบร้าน',{exact:true})).toBeVisible();
 await login(admin,'admin@letsgoja.test');await admin.goto('/admin');const storeCard=admin.locator('article').filter({has:admin.getByRole('heading',{name:storeName,exact:true})});await storeCard.getByLabel('ผลการตรวจ',{exact:true}).selectOption('approved');await storeCard.getByLabel('เหตุผล / บันทึกการตรวจ',{exact:true}).fill('ตรวจข้อมูลร้านทดสอบครบถ้วน');await storeCard.getByRole('button',{name:'บันทึกผลตรวจ',exact:true}).click();await expect(storeCard.getByText('อนุมัติแล้ว',{exact:true})).toBeVisible();
 await owner.reload();await owner.getByRole('button',{name:'ตั้งราคาและลงขาย',exact:true}).click();
 await owner.getByLabel('โรงแรม',{exact:true}).fill('Mö');await owner.getByRole('option',{name:/Mövenpick/}).click();
 await owner.getByLabel('รูมไทป์',{exact:true}).fill('Deluxe Sea View');
 await owner.getByRole('button',{name:'ถัดไป',exact:true}).click();
 await owner.getByLabel('รวมอาหารเช้า',{exact:true}).selectOption('true');
 await owner.getByLabel('ใช้คืนเสาร์ได้',{exact:true}).selectOption('false');
 const validity = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
 for (const [label, value] of [
   ['จำนวนคืนต่อใบ','1'], ['จำนวนผู้ใหญ่','2'],
   ['วันหมดอายุ',validity], ['สิทธิ์เด็ก','สอบถามโรงแรม'],
   ['เงื่อนไขจองล่วงหน้า','อย่างน้อย 7 วัน'], ['เงื่อนไขการโอนสิทธิ์','สอบถามโรงแรมก่อนโอน'],
 ]) await owner.getByLabel(label,{exact:true}).fill(value);
 await owner.getByLabel('เงื่อนไขประกาศ',{exact:true}).fill(terms);
 await owner.getByLabel('รีวิวหรือคำแนะนำ',{exact:true}).fill('รีวิวตัวอย่างพร้อมเครดิต แนะนำให้สอบถามวันว่างกับโรงแรมก่อนซื้อ');
 await owner.getByRole('button',{name:'ถัดไป',exact:true}).click();
 await owner.getByLabel('ราคาขายต่อใบ (บาท)',{exact:true}).fill('2990');
 await owner.getByLabel('จำนวนใบทั้งหมด',{exact:true}).fill('2');
 await owner.getByRole('button',{name:'ถัดไป',exact:true}).click();
 await owner.locator('#voucher-file-input').setInputFiles([1,2].map(n=>({
   name:`fixture-${n}.pdf`, mimeType:'application/pdf', buffer:Buffer.from(`%PDF-1.4\nDEMO-${suffix}-${n}\n%%EOF`),
 })));
 await owner.getByLabel('รหัสหรือ Serial ของใบที่ 1 (ถ้ามี)').fill(`SERIAL-${suffix}-1`);
 await owner.getByLabel('รหัสหรือ Serial ของใบที่ 2 (ถ้ามี)').fill(`SERIAL-${suffix}-2`);
 await owner.getByLabel('ฉันยืนยันว่ามีสิทธิ์นำวอยเชอร์นี้มาขายต่อ').check();
 await owner.getByRole('button',{name:'ตรวจตัวอย่างประกาศ',exact:true}).click();await expect(owner.getByRole('dialog')).toBeVisible();await expect(owner.getByRole('dialog').getByText(terms,{exact:true})).toBeVisible();await owner.getByRole('button',{name:'ส่งประกาศให้แอดมินตรวจสอบ',exact:true}).click();await expect(owner.getByRole('dialog')).toHaveCount(0);await expect(owner.getByRole('table').getByText('รอตรวจสอบ',{exact:true})).toBeVisible();const savedState=await(await owner.request.get('/api/state')).json();expect(savedState.offers.find((o:any)=>o.terms===terms)?.mandatoryFees).toBeNull();
 await admin.reload();const offerCard=admin.locator('article').filter({hasText:terms});await offerCard.getByText('ตรวจหลักฐานรายใบ',{exact:true}).click();for(let i=0;i<2;i++)await offerCard.getByRole('button',{name:'ยืนยันใบนี้'}).first().click();await offerCard.getByLabel('ผลการตรวจ',{exact:true}).selectOption('approved');await offerCard.getByLabel('เหตุผล / บันทึกการตรวจ',{exact:true}).fill('ตรวจเงื่อนไข เครดิต และราคาแล้ว');await offerCard.getByRole('button',{name:'บันทึกผลตรวจ',exact:true}).click();await expect(offerCard.getByText('อนุมัติแล้ว',{exact:true})).toBeVisible();
 const offerId=savedState.offers.find((o:any)=>o.terms===terms).id;
 const privateFile='/api/voucher-files/'+offerId+'/1';
 expect((await owner.request.get(privateFile)).status()).toBe(200);
 const buyerContext=await browser.newContext({baseURL});
 const buyer=await buyerContext.newPage();
 await login(buyer,'buyer@letsgoja.test');
 expect((await buyer.request.get(privateFile)).status()).toBe(404);
 async function action(actor: typeof owner, name:string, payload:Record<string,unknown>) {
   const state=await (await actor.request.get('/api/state')).json();
   const response=await actor.request.post('/api/actions',{
     headers:{origin:new URL(baseURL!).origin,'x-csrf-token':state.csrf},
     data:{action:name,...payload},
   });
   expect(response.ok(),await response.text()).toBe(true);
   return (await response.json()).result;
 }
 const {orderId}=await action(buyer,'checkout',{offerId,quantity:1});
 const purchaseFile='/api/orders/'+orderId+'/voucher-file/1';
 const privateSerials='/api/orders/'+orderId+'/voucher-serials';
 expect((await buyer.request.get(purchaseFile)).status()).toBe(404);
 expect((await buyer.request.get(privateSerials)).status()).toBe(404);
 await action(buyer,'order.pay',{orderId});
 expect((await buyer.request.get(purchaseFile)).status()).toBe(404);
 await action(owner,'order.send',{orderId});
 const received=await buyer.request.get(purchaseFile);
 expect(received.status()).toBe(200);
 const receivedText=(await received.body()).toString();
 expect(receivedText).toContain('DEMO-'+suffix);
 const issuedSlot=receivedText.match(new RegExp(`DEMO-${suffix}-([12])`))?.[1];
 expect(issuedSlot).toBeTruthy();
 const serialResponse=await buyer.request.get(privateSerials);
 expect(serialResponse.status()).toBe(200);
 expect((await serialResponse.json()).serials).toEqual([{slot:1,serial:`SERIAL-${suffix}-${issuedSlot}`}]);
 await buyer.goto('/orders/'+orderId);
 await buyer.getByRole('button',{name:'แสดงรหัสของใบที่ได้รับ'}).click();
 await expect(buyer.getByText(`SERIAL-${suffix}-${issuedSlot}`,{exact:true})).toBeVisible();
 expect((await owner.request.get(purchaseFile)).status()).toBe(404);
 expect((await owner.request.get(privateSerials)).status()).toBe(404);
 await owner.reload();
 await owner.getByRole('button',{name:/ประกาศ \(/}).click();
 await expect(owner.getByRole('table').getByText('เปิดขาย',{exact:true})).toBeVisible();
 await buyerContext.close();await ownerContext.close();await adminContext.close();
});
