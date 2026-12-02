/* Browser-local checkout, delivery and creator sales for the interactive demo. */
(() => {
  'use strict';
  const platform = () => window.Stay;
  const esc = value => platform().esc(String(value ?? ''));
  const money = value => platform().money(Number(value) || 0);
  const hotelOf = offer => platform().hotels.find(hotel => hotel.id === offer?.hotelId);
  const lookup = id => platform().state.orders.find(order => order.id === id);
  const offers = () => platform().getOffers();
  const orderOffer = order => order.offer || platform().getOffer(order.offerId);
  const stock = offer => platform().remaining(offer);
  const digital = offer => offer.type === 'digital';
  const delivery = offer => digital(offer) ? 'E-Voucher' : 'ฉบับกระดาษ';
  const hotelLink = offer => '#hotel/' + encodeURIComponent(offer.hotelId);
  const thaiDate = value => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? esc(value) : date.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bangkok'});
  };
  const code = () => globalThis.crypto?.randomUUID?.().slice(0,8).toUpperCase() || Math.random().toString(36).slice(2,10).toUpperCase();
  const statusText = {paid:'รอผู้ขายจัดส่ง',sent:'รอผู้ซื้อยืนยันรับ',received:'รับ Voucher แล้ว'};
  const demo = '<span class="vf-demo"><i></i>โหมดทดลอง</span>';
  const iconPaths = {
    shield:'<path d="M12 21c4.5-2.1 7.5-5.8 7.5-11V5.5L12 3 4.5 5.5V10c0 5.2 3 8.9 7.5 11Z"/><path d="m8.8 11.8 2.2 2.2 4.3-4.5"/>',
    ticket:'<path d="M3 7.5C3 6.1 4.1 5 5.5 5h13C20 5 21 6.1 21 7.5v2.4a2.2 2.2 0 0 0 0 4.2v2.4c0 1.4-1 2.5-2.5 2.5h-13C4.1 19 3 17.9 3 16.5v-2.4a2.2 2.2 0 0 0 0-4.2Z"/><path d="M15 6v2m0 3v2m0 3v2"/>',
    box:'<path d="m3 7 9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10m-4.5-16 9 4"/>',
    wallet:'<path d="M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12a2 2 0 0 0 2 2h15V8Zm0 4h-5v4h5"/><path d="M17 14h.01"/>',
    cart:'<path d="M3 4h2l2.4 11h10.8l2.2-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
    book:'<path d="M4 4h12l4 4v12H4Zm11 0v5h5M8 12h8m-8 4h5"/>',
    person:'<circle cx="12" cy="7" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    home:'<path d="m3 11 9-8 9 8m-15-2v12h12V9m-8 12v-7h4v7"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    bell:'<path d="M4 17h16l-2-3v-4a6 6 0 0 0-12 0v4l-2 3Zm6 3h4"/>',
    bag:'<path d="M4 8h16l1 13H3L4 8Zm4 0V6a4 4 0 0 1 8 0v2"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    history:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
    back:'<path d="m14 6-6 6 6 6"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
    pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    card:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/>'
  };
  const ic=(name,size=20)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(iconPaths[name]||iconPaths.ticket)+'</svg>';
  const pill=order=>'<span class="vf-status vf-'+order.status+'">'+esc(statusText[order.status]||'คำสั่งซื้อ')+'</span>';
  const btn=(text,href,kind='main',symbol='')=>'<a class="vf-btn vf-'+kind+'" href="'+esc(href)+'">'+(symbol?ic(symbol,17):'')+esc(text)+'</a>';
  const notice=(message,symbol='info')=>'<div class="vf-notice">'+ic(symbol,18)+'<span>'+message+'</span></div>';
  const title=(name,subtitle='',extra='')=>'<header class="vf-head"><div><h1>'+esc(name)+'</h1>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div>'+extra+'</header>';
  const crumb=(name,target='#',prev='ค้นหาโรงแรม')=>'<nav class="vf-crumb" aria-label="เส้นทาง"><a href="'+esc(target)+'">'+esc(prev)+'</a><span>/</span><span>'+esc(name)+'</span></nav>';
  const section=(heading,body,symbol='')=>'<section class="vf-panel">'+(heading?'<h2>'+(symbol?ic(symbol,22):'')+esc(heading)+'</h2>':'')+body+'</section>';
  const field=(label,control)=>'<label class="vf-field"><span>'+esc(label)+'</span>'+control+'</label>';
  const amount=(label,val,cls='')=>'<div class="vf-amount '+cls+'"><span>'+esc(label)+'</span><strong>'+val+'</strong></div>';
  const shell=markup=>'<div class="vf-wrap">'+markup+'</div>';
  const empty=(heading,body,label,href,ico='ticket')=>'<div class="vf-empty"><div>'+ic(ico,34)+'</div><h2>'+esc(heading)+'</h2><p>'+esc(body)+'</p>'+btn(label,href)+'</div>';
  const soldOut=()=>shell(empty('Voucher ใบนี้หมดแล้ว','เลือกดูข้อเสนออื่นจากโรงแรมและบล็อกเกอร์ในระบบได้','กลับไปค้นหาโรงแรม','#'));
  const termsText=offer=>Array.isArray(offer.terms)?offer.terms.join(' · '):offer.terms||'ติดต่อโรงแรมเพื่อตรวจสอบวันว่างและเงื่อนไขก่อนเข้าพัก';
  function offerCover(offer) {
    const hotel=hotelOf(offer);
    return '<div class="vf-product"><img src="'+esc(hotel?.img)+'" alt="'+esc(hotel?.name||'โรงแรม')+'"><div><span class="vf-kind">'+ic(digital(offer)?'mail':'ticket',14)+esc(delivery(offer))+'</span><h3>'+esc(hotel?.name)+'</h3><p>'+esc(offer.room)+' · '+esc(offer.nights||1)+' คืน</p><small>'+ic('person',14)+esc(offer.seller)+'</small></div></div>';
  }
  function checkout(id) {
    const offer=platform().getOffer(id);
    if (!offer || stock(offer)<1) return soldOut();
    const isE=digital(offer);
    const recipientFields=isE?field('อีเมลผู้รับ','<input name="recipient" type="email" value="guest@example.com" maxlength="100" required>'):
      field('ที่อยู่จัดส่งต้นฉบับ','<textarea name="recipient" rows="2" maxlength="220" required>99 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10000</textarea>');
    const who='<div class="vf-recipient">'+field('ชื่อผู้รับ','<input name="guest" value="ผู้รับตัวอย่าง" maxlength="60" required>')+recipientFields+'</div><p class="vf-hint">ใช้ข้อมูลตัวอย่างที่กรอกไว้ได้เลย</p>';
    const summary=offerCover(offer)+'<div class="vf-rule"></div>'+amount('ราคา Voucher 1 ใบ',money(offer.price))+amount('ค่าจัดส่ง','รวมแล้ว')+amount('ยอดชำระจำลอง',money(offer.price),'vf-total')+notice('ระบบพักเงินไว้จนกว่าคุณจะยืนยันว่าได้รับ Voucher','shield')+'<button class="vf-btn vf-main vf-full" type="submit" form="vfCheckout">'+ic('card',18)+'ยืนยันการชำระเงินจำลอง</button><a class="vf-minilink" href="'+esc(hotelLink(offer))+'">กลับไปเลือกข้อเสนอ</a>';
    return shell(crumb('ยืนยันคำสั่งซื้อ',hotelLink(offer),'ข้อเสนอของโรงแรม')+title('ยืนยันคำสั่งซื้อ','ตรวจสอบ Voucher และข้อมูลรับสินค้า',demo)+'<div class="vf-columns"><form id="vfCheckout" data-flow-form="checkout" data-offer="'+esc(id)+'">'+section('ผู้รับ '+delivery(offer),who,isE?'mail':'box')+section('วิธีชำระเงิน','<div class="vf-pay"><span class="vf-round">'+ic('wallet',22)+'</span><div><strong>โอนเงินเข้าระบบจำลอง</strong><p>กดยืนยันเพื่อทดลองซื้อได้ทันที โดยไม่มีการตัดเงินจริง</p></div><span class="vf-selected">'+ic('check',13)+'</span></div>','card')+section('เงื่อนไขของใบนี้','<p class="vf-copy">'+esc(termsText(offer))+'</p><p class="vf-hint">ซื้อแล้วโทรจองวันเข้าพักกับโรงแรมตามเงื่อนไขของ Voucher</p>','ticket')+'</form><aside>'+section('สรุปคำสั่งซื้อ',summary)+'</aside></div>');
  }
  function orders() {
    const all=platform().state.orders.slice().reverse();
    return shell(crumb('คำสั่งซื้อของฉัน')+title('คำสั่งซื้อของฉัน','ติดตามการส่งมอบและยืนยันรับ Voucher ของคุณ',demo)+(all.length?'<div class="vf-buyerlist">'+all.map(order=>'<article class="vf-panel"><div class="vf-line"><span class="vf-meta">คำสั่งซื้อ #'+esc(order.id)+'</span>'+pill(order)+'</div>'+offerCover(orderOffer(order))+'<div class="vf-rule"></div><div class="vf-line"><div><small>ยอดชำระ</small><strong class="vf-price">'+money(order.total)+'</strong></div>'+btn('ดูคำสั่งซื้อ','#order/'+order.id,'soft')+'</div></article>').join('')+'</div>':empty('ยังไม่มีคำสั่งซื้อ','เมื่อซื้อ Voucher แล้ว คุณจะติดตามการส่งมอบได้ที่นี่','ค้นหาโรงแรม','#','bag')));
  }
  function timeline(order) {
    const isE=digital(orderOffer(order));
    return '<ol class="vf-timeline">'+[
      ['ชำระเงินเข้าระบบ','ระบบพักยอด '+money(order.total)+' ไว้ให้ผู้ซื้อ',order.created,0],
      [isE?'ผู้ขายส่ง E-Voucher':'ผู้ขายส่งต้นฉบับ',order.sent?(isE?'เปิดดูบัตรในคำสั่งซื้อนี้ได้':'จัดส่งแล้ว · '+esc(order.tracking)):'รอการจัดส่งจากบล็อกเกอร์',order.sent,1],
      ['ผู้ซื้อยืนยันรับ Voucher',order.received?'บันทึกการรับสินค้าเรียบร้อย':'เมื่อได้รับแล้ว ยืนยันรับเพื่อจ่ายยอดสุทธิให้ผู้ขาย',order.received,2]
    ].map(([name,desc,when,i])=>'<li class="'+(when?'vf-done':'')+'"><span class="vf-dot">'+(when?ic('check',13):'')+'</span><div><strong>'+esc(name)+'</strong><p>'+desc+'</p></div>'+(when?'<time>'+thaiDate(when)+'</time>':'')+'</li>').join('')+'</ol>';
  }
  function digitalTicket(order) {
    const offer=orderOffer(order);
    return '<div class="vf-document"><div class="vf-line"><span class="vf-kind">'+ic('ticket',16)+' E-Voucher ตัวอย่าง</span><span class="vf-meta">บัตรจำลอง</span></div><h3>'+esc(hotelOf(offer)?.name)+'</h3><p>'+esc(offer.room)+' · '+esc(offer.nights||1)+' คืน</p><div class="vf-ticketcode">DEMO-'+esc(order.id)+'</div><p>ออเดอร์ตัวอย่างสำหรับทดสอบการรับสินค้า</p><button class="vf-btn vf-soft" type="button" data-flow-download="'+esc(order.id)+'">'+ic('download',16)+'ดาวน์โหลดบัตรตัวอย่าง</button></div>';
  }
  function orderDetail(id) {
    const order=lookup(id);
    if (!order) return shell(empty('ไม่พบคำสั่งซื้อนี้','เปิดรายการคำสั่งซื้อของคุณเพื่อดูออเดอร์ที่มีอยู่','ดูคำสั่งซื้อ','#orders','bag'));
    const offer=orderOffer(order), isE=digital(offer);
    const message={paid:'ชำระเงินสำเร็จ · ระบบพักเงินไว้แล้ว',sent:'ผู้ขายจัดส่งแล้ว · ระบบยังพักเงินอยู่',received:'ยืนยันรับแล้ว · จ่ายเงินให้ผู้ขายเรียบร้อย'}[order.status];
    const statusBox='<div class="vf-statushero '+(order.status==='received'?'vf-success':'')+'"><span class="vf-round">'+ic(order.status==='received'?'check':'shield',25)+'</span><div><strong>'+esc(message)+'</strong><p>'+esc(order.status==='paid'?'แจ้งคำสั่งซื้อให้ '+offer.seller+' แล้ว':order.status==='sent'?'โปรดยืนยันหลังจากได้รับและตรวจสอบ Voucher':'ใช้ Voucher เพื่อติดต่อโรงแรมและจองวันเข้าพักตามเงื่อนไข')+'</p></div></div>';
    const proof=order.status!=='paid'?(isE?digitalTicket(order):'<div class="vf-proof">'+ic('box',22)+'<div><strong>'+esc(order.carrier||'พัสดุจำลอง')+'</strong><p>เลขติดตาม <b>'+esc(order.tracking)+'</b></p></div></div>'):'';
    const receive=order.status==='sent'?'<form data-flow-form="receive" data-id="'+esc(order.id)+'" class="vf-receive"><label><input type="checkbox" required><span>ฉันได้รับและตรวจสอบ Voucher แล้ว</span></label><button type="submit" class="vf-btn vf-main">'+ic('check',17)+'ยืนยันรับ Voucher</button></form>':'';
    const next=order.status==='paid'?section('ลองขั้นตอนของผู้ขาย','<p class="vf-copy">สลับไปที่ศูนย์ผู้ขายเพื่อทดลองจัดส่ง '+esc(delivery(offer))+' ของออเดอร์นี้</p>'+btn('ไปจัดส่งในมุมผู้ขาย','#seller/'+order.id,'soft','box')):'';
    const summary=offerCover(offer)+'<div class="vf-rule"></div>'+amount('จำนวน',esc(order.qty)+' ใบ')+amount('ชำระเข้าระบบ',money(order.total),'vf-total')+amount('สถานะเงิน',order.status==='received'?'จ่ายให้ผู้ขายแล้ว':'พักไว้ในระบบ')+(order.status==='received'?btn('ดูยอดสุทธิในมุมผู้ขาย','#seller/'+order.id,'soft','wallet'):'');
    const recipient='<strong>'+esc(order.guest)+'</strong><p class="vf-copy">'+esc(order.recipient)+'</p>';
    return shell(crumb('รายละเอียดคำสั่งซื้อ','#orders','คำสั่งซื้อของฉัน')+title('รายละเอียดคำสั่งซื้อ','หมายเลข '+order.id+' · '+thaiDate(order.created),demo)+statusBox+'<div class="vf-columns"><div>'+section('ติดตามคำสั่งซื้อ',timeline(order)+proof+receive,'history')+section(isE?'ผู้รับ E-Voucher':'ผู้รับพัสดุ',recipient,isE?'mail':'box')+next+'</div><aside>'+section('Voucher ของคุณ',summary)+'</aside></div>');
  }
  let activeSeller='';
  let sellerTab='orders';
  function salesCard(order) {
    const offer=orderOffer(order), isE=digital(offer);
    const ship=order.status==='paid'?'<form class="vf-ship" data-flow-form="ship" data-id="'+esc(order.id)+'">'+(isE?'<p class="vf-copy">ส่งบัตรจำลองเข้าคำสั่งซื้อให้ผู้ซื้อเปิดดูและดาวน์โหลด</p>':field('เลขติดตามพัสดุจำลอง','<input name="tracking" value="DEMO-'+esc(order.id)+'" maxlength="60" required>'))+'<button class="vf-btn vf-main" type="submit">'+ic(isE?'mail':'box',17)+esc(isE?'ส่ง E-Voucher ให้ผู้ซื้อ':'ยืนยันจัดส่งพัสดุ')+'</button></form>':'';
    const after=order.status==='sent'?'<div class="vf-handoff">'+notice('ส่งมอบแล้ว เงินจะเข้ายอดผู้ขายเมื่อผู้ซื้อกดยืนยันรับ','shield')+btn('ไปยืนยันรับในมุมผู้ซื้อ','#order/'+order.id,'soft','person')+'</div>':order.status==='received'?'<div class="vf-rule"></div>'+amount('ค่าบริการฝากขาย 10%','−'+money(order.fee))+amount('ยอดสุทธิที่ได้รับ',money(order.payout),'vf-green'):'';
    return '<article class="vf-panel" id="vf-order-'+esc(order.id)+'"><div class="vf-line"><span class="vf-meta">#'+esc(order.id)+'</span>'+pill(order)+'</div>'+offerCover(offer)+'<div class="vf-rule"></div>'+amount('ยอดคำสั่งซื้อ',money(order.total))+'<div class="vf-deliveryaddr"><span>'+ic(isE?'mail':'box',16)+' '+(isE?'ส่งให้':'จัดส่งให้')+' '+esc(order.guest)+'</span><small>'+esc(order.recipient)+'</small></div>'+ship+after+'</article>';
  }
  function seller(target) {
    const selected=target&&lookup(target);
    if(selected){activeSeller=orderOffer(selected).seller;sellerTab='orders';}
    if(!activeSeller){const latest=platform().state.orders.at(-1);activeSeller=(latest&&orderOffer(latest).seller)||offers().find(x=>/hello.?world/i.test(x.seller))?.seller||offers()[0]?.seller||'HelloWorld';}
    const sellerNames=[...new Set([...offers().map(x=>x.seller),...platform().state.orders.map(x=>orderOffer(x).seller),activeSeller])];
    const all=platform().state.orders.filter(x=>orderOffer(x).seller===activeSeller).slice().reverse();
    if(selected)all.sort((a,b)=>(b.id===target)-(a.id===target));
    const outstanding=all.filter(x=>x.status==='paid').length;
    const released=all.filter(x=>x.status==='received').reduce((n,x)=>n+x.payout,0);
    const held=all.filter(x=>x.status!=='received').reduce((n,x)=>n+x.total,0);
    const list=offers().filter(x=>x.seller===activeSeller);
    const chooser=field('จำลองร้านของบล็อกเกอร์','<select data-flow-seller>'+sellerNames.map(n=>'<option '+(n===activeSeller?'selected ':'')+'value="'+esc(n)+'">'+esc(n)+'</option>').join('')+'</select>');
    const stat=(label,value,symbol)=>'<div class="vf-stat">'+ic(symbol,20)+'<div><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div></div>';
    const tabs='<div class="vf-tabs" role="group" aria-label="มุมมองผู้ขาย"><button type="button" data-flow-tab="orders" aria-pressed="'+(sellerTab==='orders')+'" class="'+(sellerTab==='orders'?'on':'')+'">คำสั่งซื้อ ('+all.length+')</button><button type="button" data-flow-tab="listings" aria-pressed="'+(sellerTab==='listings')+'" class="'+(sellerTab==='listings'?'on':'')+'">Voucher ที่ลงขาย ('+list.length+')</button></div>';
    const myListings='<div class="vf-buyerlist">'+list.map(x=>'<article class="vf-panel">'+offerCover(x)+'<div class="vf-rule"></div>'+amount('ราคา',money(x.price))+'<div class="vf-line"><span class="vf-kind">เหลือ '+stock(x)+' ใบ</span>'+btn('ดูหน้าโรงแรม',hotelLink(x),'soft')+'</div></article>').join('')+'</div>';
    const contents=sellerTab==='listings'?(list.length?myListings:empty('ยังไม่มี Voucher ที่ลงขาย','สร้างข้อเสนอของคุณสำหรับหนึ่งในโรงแรมที่มีในระบบ','ลงขาย Voucher','#sell','ticket')):all.length?'<div class="vf-sales">'+all.map(salesCard).join('')+'</div>':empty('ยังไม่มีคำสั่งซื้อสำหรับร้านนี้','ลองซื้อ Voucher จากร้านนี้ในมุมผู้ซื้อ หรือเลือกดูบล็อกเกอร์ร้านอื่น','เลือกซื้อ Voucher','#','bag');
    return shell(crumb('ศูนย์ผู้ขาย')+title('ศูนย์ผู้ขาย','จัดการข้อเสนอ ส่งมอบ Voucher และดูยอดรับเงิน',btn('ตั้งราคาและลงขาย','#sell','main','plus'))+'<div class="vf-sellerpick">'+chooser+demo+'</div><div class="vf-stats">'+stat('ออเดอร์รอจัดส่ง',outstanding+' รายการ','box')+stat('ยอดขายที่พักในระบบ',money(held),'shield')+stat('รับสุทธิแล้ว',money(released),'wallet')+'</div>'+tabs+contents);
  }
  function read(form,key) {return String(new FormData(form).get(key)||'').trim();}
  function navigate(path) {platform().go(path);}
  function saveAndRefresh() {platform().save();platform().render();}
  function formError(form,message) {
    let el=form.querySelector('[data-flow-error]');
    if(!el){el=document.createElement('p');el.dataset.flowError='';el.className='vf-error';el.setAttribute('role','alert');form.append(el);}
    el.textContent=message;el.scrollIntoView({block:'center'});delete form.dataset.busy;
  }
  document.addEventListener('submit',event=>{
    const form=event.target.closest('form[data-flow-form]');
    if(!form)return;
    event.preventDefault();
    if(form.dataset.busy)return;
    form.dataset.busy='true';
    const task=form.dataset.flowForm;
    if(task==='checkout'){
      const offer=platform().getOffer(form.dataset.offer);
      if(!offer||stock(offer)<1){platform().render();return;}
      const guest=read(form,'guest'),recipient=read(form,'recipient');
      if(!guest||!recipient){formError(form,'กรุณาระบุข้อมูลผู้รับ');return;}
      const id='LGJ-'+code();
      const total=Number(offer.price), fee=Math.round(total*0.10*100)/100;
      platform().state.orders.push({id,offerId:offer.id,qty:1,offer:{...offer},total,fee,payout:Math.round((total-fee)*100)/100,status:'paid',guest,recipient,created:new Date().toISOString(),sent:null,received:null});
      activeSeller=offer.seller;sellerTab='orders';platform().save();navigate('order/'+id);return;
    }
    if(task==='ship'){
      const order=lookup(form.dataset.id);
      if(!order||order.status!=='paid'){platform().render();return;}
      if(!digital(orderOffer(order))){
        const tracking=read(form,'tracking');
        if(!tracking){formError(form,'กรุณาระบุเลขติดตามพัสดุ');return;}
        order.tracking=tracking;order.carrier='บริการจัดส่งตัวอย่าง';
      }
      order.sent=new Date().toISOString();order.status='sent';saveAndRefresh();return;
    }
    if(task==='receive'){
      const order=lookup(form.dataset.id);
      if(!order||order.status!=='sent'){platform().render();return;}
      if(!form.querySelector('input[type=checkbox]')?.checked){delete form.dataset.busy;return;}
      order.received=new Date().toISOString();order.status='received';saveAndRefresh();return;
    }
    if(task==='listing'){
      const seller=read(form,'seller'),room=read(form,'room'),terms=read(form,'terms'),review=read(form,'review');
      if(!seller||!room||!terms||!review){formError(form,'กรุณากรอกรายละเอียดให้ครบ');return;}
      const hotelId=read(form,'hotelId');
      if(!platform().hotels.some(h=>h.id===hotelId)){formError(form,'กรุณาเลือกโรงแรมในระบบ');return;}
      const listing={id:'listing-'+code(),hotelId,seller,room,terms,review,initials:Array.from(seller).slice(0,2).join('').toUpperCase(),type:read(form,'type'),price:Number(read(form,'price')),qty:Number(read(form,'qty')),nights:Number(read(form,'nights')),expires:thaiDate(read(form,'expires')),guests:Number(read(form,'guests')),breakfast:!!read(form,'breakfast'),weekend:!!read(form,'weekend')};
      platform().state.listings.push(listing);activeSeller=seller;sellerTab='listings';platform().save();navigate('seller');return;
    }
  });
  document.addEventListener('change',event=>{
    const select=event.target.closest('[data-flow-seller]');
    if(!select)return;
    activeSeller=select.value;
    if(location.hash!=='#seller')navigate('seller');else platform().render();
  });
  document.addEventListener('click',event=>{
    const tab=event.target.closest('[data-flow-tab]');
    if(tab){sellerTab=tab.dataset.flowTab;if(location.hash!=='#seller')navigate('seller');else platform().render();return;}
    const download=event.target.closest('[data-flow-download]');
    if(!download)return;
    const order=lookup(download.dataset.flowDownload);
    if(!order||order.status==='paid'||!digital(orderOffer(order)))return;
    const offer=orderOffer(order);
    const doc='<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>E-Voucher ตัวอย่าง</title><body style="max-width:620px;margin:48px auto;padding:30px;border:2px dashed #859cbd;font:16px/1.7 system-ui;color:#172e49"><b>Let\'s Go Ja · E-Voucher ตัวอย่าง</b><h1>'+esc(hotelOf(offer)?.name)+'</h1><p>'+esc(offer.room)+' · '+esc(offer.nights||1)+' คืน</p><h2>DEMO-'+esc(order.id)+'</h2><p>ผู้ขาย '+esc(offer.seller)+'</p><p>ใช้เพื่อทดลองระบบเท่านั้น</p></body></html>';
    const url=URL.createObjectURL(new Blob([doc],{type:'text/html;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='LetsGoJa-Demo-'+order.id+'.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  window.renderFlow=path=>{
    if(typeof path==='string')path=path.replace(/^#/,'').split('/');
    switch(path[0]){
      case 'checkout':return checkout(path[1]);
      case 'orders':return orders();
      case 'order':return orderDetail(path[1]);
      case 'seller':return seller(path[1]);
      case 'sell':return window.PriceForm.render(activeSeller);
      default:return '';
    }
  };
})();
