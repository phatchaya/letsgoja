(() => {
  'use strict';

  const ownRoom = '__letsgoja_custom_room__';
  const day = 86400000;
  const esc = value => window.Stay.esc(value);
  const money = value => window.Stay.money(value);
  const icon = (name, size = 19) => window.Stay.icon(name, size);
  const dates = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const title = (name, text) => '<div class="sp-card-title"><span>'+icon(name,20)+'</span><h2>'+text+'</h2></div>';
  const field = (label, control) => '<label class="sp-field"><span>'+label+'</span>'+control+'</label>';

  function roomOptions(hotelId, selected) {
    const rooms = window.PricingData.rooms(hotelId);
    const options = rooms.map(room => '<option value="'+esc(room)+'"'+(room === selected ? ' selected' : '')+'>'+esc(room)+'</option>');
    return options.join('')+'<option value="'+ownRoom+'"'+(!rooms.length ? ' selected' : '')+'>ระบุประเภทห้องเอง…</option>';
  }

  function propertySummary(hotel) {
    return '<img src="'+esc(hotel.img)+'" alt=""><div><small>'+icon('pin',14)+esc(hotel.city)+'</small><strong>'+esc(hotel.name)+'</strong></div>';
  }

  function criteriaSummary(criteria) {
    return criteria.nights+' คืน · '+criteria.guests+' คน · '+(criteria.breakfast ? 'รวมอาหารเช้า' : 'ไม่รวมอาหารเช้า')+' · '+(criteria.weekend ? 'ใช้คืนเสาร์ได้' : 'งดคืนเสาร์');
  }

  function comparison(criteria) {
    return window.PricingData.compare(criteria.hotelId, criteria.room, criteria.nights, criteria.guests, criteria.breakfast, criteria.weekend, criteria.expires);
  }

  const saleDates = new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric'
  });

  function saleHistory(data) {
    if (data.median===null || data.sales.length===0) return '';
    const prices = data.sales.map(sale => sale.price);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    const range = low===high ? money(low) : money(low)+'–'+money(high);
    const rows = [...data.sales].sort((a,b)=>new Date(b.date)-new Date(a.date)).map(sale =>
      '<div class="sp-history-row sp-offer"><div><strong>'+esc(sale.seller)+'</strong><small>'+
      esc(saleDates.format(new Date(sale.date)))+' · '+esc(sale.qty)+' ใบ · '+
      (sale.simulated?'ประวัติจำลอง':'รายการทดลองในเบราว์เซอร์')+'</small></div><b>'+money(sale.price)+' / ใบ</b></div>'
    );
    return '<details class="sp-comps sp-sales"><summary>'+icon('clock',16)+' ดูราคาที่ขายสำเร็จแต่ละรายการ '+icon('chevron',15)+'</summary>'+
      '<p class="sp-hint">ช่วงราคาขายสำเร็จต่อใบ <strong>'+range+'</strong> ใน 60 วันล่าสุด</p>'+rows.join('')+'</details>';
  }

  function marketCard(data) {
    const amount = data.offers.length;
    const range = amount ? (data.low===data.high ? money(data.low) : money(data.low)+'–'+money(data.high)) : 'ยังไม่มีข้อเสนอ';
    const rangeClass = amount ? '' : ' class="sp-empty-value"';
    const saleClass = data.median===null ? ' class="sp-empty-value"' : '';
    const countSold = data.salesCount+' ใบ จาก '+data.sellerCount+' ร้าน';
    const asks = data.offers.map(offer => '<div class="sp-offer"><div><strong>'+esc(offer.seller)+'</strong><small>'+esc(offer.type==='digital'?'E-Voucher':'ฉบับกระดาษ')+' · เหลือ '+esc(offer.remaining)+' ใบ · ใช้ถึง '+esc(offer.expires)+'</small></div><b>'+money(offer.price)+'</b><p>'+esc(offer.terms)+'</p></div>').join('');
    const validity = data.expiryBand==='near'?'อายุคงเหลือไม่เกิน 30 วัน':data.expiryBand==='standard'?'อายุคงเหลือมากกว่า 30 วัน':'';
    const hint = data.expiryBand==='expired'?'วันหมดอายุผ่านไปแล้ว กรุณาเลือกวันที่ใหม่':data.expiryBand==='invalid'?'กรุณาระบุวันหมดอายุให้ครบ':data.median===null?'จะแสดงราคาขายสำเร็จเมื่อมีอย่างน้อย 5 ใบ จาก 2 ร้านขึ้นไปใน 60 วัน':'ค่ามัธยฐานคือราคาตรงกลางเมื่อเรียงยอดขายสำเร็จจากต่ำไปสูง';
    return '<div class="sp-metrics"><div class="sp-metric sp-ask"><span>'+icon('ticket',16)+' ราคาที่กำลังตั้งขาย</span><strong'+rangeClass+'>'+range+'</strong><small>'+(amount?amount+' ข้อเสนอที่เทียบได้':'ยังไม่มีรายการที่เงื่อนไขตรงกัน')+'</small></div>'+
      '<div class="sp-metric sp-sold"><span>'+icon('clock',16)+' ราคากลางที่ขายสำเร็จ</span><strong'+saleClass+'>'+(data.median===null?'ข้อมูลยังไม่พอ':money(data.median))+'</strong><small>'+countSold+' · 60 วันล่าสุด</small></div></div>'+
      '<p class="sp-hint">'+hint+'</p>'+
      (amount ? '<details class="sp-comps sp-offers"><summary>'+icon('search',16)+' ดูข้อเสนอที่ใช้เปรียบเทียบ ('+amount+') '+icon('chevron',15)+'</summary>'+asks+'</details>' : '')+
      saleHistory(data)+(validity?'<small class="sp-band">เปรียบเทียบใบที่'+validity+' ราคาอาจต่างตามค่าพักเสาร์และวันงดใช้</small>':'');
  }

  function criteriaOf(form) {
    const values = new FormData(form);
    return {
      hotelId: values.get('hotelId'), room: values.get('room')||'', nights: Number(values.get('nights')),
      guests: Number(values.get('guests')), breakfast: values.has('breakfast'), weekend: values.has('weekend'),
      expires: values.get('expires')
    };
  }

  function payout(amount) {
    if (!Number.isInteger(amount) || amount<=0 || amount>1000000) return {gross:'—',fee:'—',net:'—'};
    const fee = Math.round(amount*10)/100;
    return {gross:money(amount), fee:money(fee), net:money(Math.round((amount-fee)*100)/100)};
  }

  function render(activeSeller) {
    const hotels = window.Stay.hotels;
    const hotel = hotels.find(h=>h.id==='movenpick') || hotels[0];
    const room = window.PricingData.rooms(hotel.id)[0] || '';
    const now = Date.now();
    const expires = dates.format(new Date(now+180*day));
    const criteria = {hotelId:hotel.id,room,nights:1,guests:2,breakfast:true,weekend:false,expires};
    const options = hotels.map(h=>'<option value="'+esc(h.id)+'"'+(h.id===hotel.id?' selected':'')+'>'+esc(h.name)+'</option>').join('');
    const amount = 2850;
    const totals = payout(amount);
    const conditions =
      '<details class="sp-conditions"><summary>'+icon('filter',17)+' เงื่อนไขที่ใช้เทียบราคา '+icon('chevron',15)+'</summary>'+
        '<p class="sp-criteria-line" data-sp-criteria>'+criteriaSummary(criteria)+'</p><div class="sp-fields">'+
        field('จำนวนคืนต่อใบ','<input type="number" name="nights" min="1" max="30" step="1" value="1" required>')+
        field('จำนวนผู้ใหญ่','<input type="number" name="guests" min="1" max="12" step="1" value="2" required>')+
        field('วันหมดอายุ','<input type="date" name="expires" min="'+dates.format(new Date(now))+'" value="'+expires+'" required>')+
        '</div><div class="sp-checks"><label><input type="checkbox" name="breakfast" checked> รวมอาหารเช้า</label><label><input type="checkbox" name="weekend"> ใช้คืนเสาร์ได้</label></div></details>';
    const product = '<section class="sp-card sp-product">'+title('hotel','วอยเชอร์ที่ต้องการขาย')+
      '<div class="sp-property" data-sp-property>'+propertySummary(hotel)+'</div><div class="sp-fields">'+
      field('โรงแรม','<select name="hotelId" required>'+options+'</select>')+
      field('ประเภทห้อง','<select data-sp-rooms name="room" required>'+roomOptions(hotel.id,room)+'</select>')+
      '</div><div data-sp-custom hidden>'+field('ชื่อประเภทห้องของคุณ','<input data-sp-custom-input maxlength="70" placeholder="ชื่อห้องตามที่ระบุบนวอยเชอร์" disabled>')+'</div>'+conditions+'</section>';
    const market = '<section class="sp-card sp-market">'+title('sort','ราคาของวอยเชอร์ใกล้เคียง')+
      '<div data-sp-market aria-live="polite">'+marketCard(comparison(criteria))+'</div></section>';
    const price = '<aside class="sp-card sp-price">'+title('wallet','ตั้งราคาของคุณ')+
      '<label class="sp-field sp-price-label" for="sp-price-input">ราคาขายต่อใบ</label><div class="sp-money-input"><span aria-hidden="true">฿</span>'+
        '<input id="sp-price-input" name="price" aria-describedby="sp-price-note" type="number" min="1" max="1000000" step="1" value="'+amount+'" required inputmode="numeric"></div>'+
      '<div class="sp-adjust"><button type="button" data-sp-step="-50" aria-label="ลดราคา 50 บาท">−50 บาท</button><button type="button" data-sp-step="50" aria-label="เพิ่มราคา 50 บาท">+50 บาท</button></div>'+
      '<p class="sp-hint" id="sp-price-note">ตั้งราคาได้เอง แม้สูงหรือต่ำกว่าราคาอ้างอิง</p>'+
      '<div class="sp-breakdown" aria-live="polite"><div><span>ราคาขายต่อใบ</span><strong data-sp-gross>'+totals.gross+'</strong></div>'+
      '<div><span>ค่าฝากขายตัวอย่าง 10%</span><strong data-sp-fee>'+totals.fee+'</strong></div>'+
      '<div class="sp-total"><span>คุณจะได้รับสุทธิต่อใบ</span><strong data-sp-net>'+totals.net+'</strong></div></div>'+
      '<button type="submit" class="sp-submit">'+icon('shop',18)+' ลงขายวอยเชอร์จำลอง</button><p class="sp-hint sp-private">รายการที่ลงขายจะแสดงบนเบราว์เซอร์นี้</p></aside>';
    const details = '<section class="sp-card sp-details">'+title('paper','รายละเอียดประกาศ')+'<div class="sp-fields">'+
      field('ชื่อผู้ขายหรือร้านค้า','<input name="seller" maxlength="60" required value="'+esc(activeSeller||'HelloWorld')+'">')+
      field('จำนวนใบที่ลงขาย','<input name="qty" type="number" min="1" max="100" value="1" required>')+
      field('วิธีส่งมอบ','<select name="type"><option value="paper">จัดส่งต้นฉบับกระดาษ</option><option value="digital" selected>ส่ง E-Voucher</option></select>')+'</div><div class="sp-fields sp-notes">'+
      field('เงื่อนไขประกาศตัวอย่าง','<textarea name="terms" rows="2" maxlength="450" required>โทรจองวันพักล่วงหน้ากับโรงแรมตามเงื่อนไขบนบัตร การจองขึ้นอยู่กับห้องว่าง</textarea>')+
      field('รีวิวหรือคำแนะนำจากร้าน','<textarea name="review" rows="2" maxlength="600" required>คำแนะนำตัวอย่างจากร้าน ผู้ที่มีวันเดินทางแน่นอนควรตรวจสอบวันว่างกับโรงแรมก่อนซื้อ</textarea>')+
      '</div></section>';
    return '<div class="sp-wrap"><nav class="sp-crumb" aria-label="ตำแหน่งหน้า"><a href="#seller">ศูนย์ผู้ขาย</a>'+icon('right',13)+'<span>ลงขายวอยเชอร์</span></nav>'+
      '<div class="sp-head"><div><h1>ตั้งราคาวอยเชอร์</h1><p>เทียบราคาห้องพักที่เงื่อนไขใกล้กัน แล้วเลือกราคาขายของคุณ</p></div><span class="sp-demo">'+icon('info',15)+' ข้อมูลจำลอง</span></div>'+
      '<form class="sp-layout" data-sp-form data-flow-form="listing"><div class="sp-left">'+product+market+'</div>'+price+details+'</form></div>';
  }

  function updatePrice(form) {
    const result = payout(form.elements.price.valueAsNumber);
    for (const key of ['gross','fee','net']) form.querySelector('[data-sp-'+key+']').textContent=result[key];
  }

  function updateMarket(form) {
    const criteria = criteriaOf(form);
    const opened = ['sp-offers','sp-sales'].filter(name=>form.querySelector('.'+name)?.open);
    form.querySelector('[data-sp-criteria]').textContent = criteriaSummary(criteria);
    const market = form.querySelector('[data-sp-market]');
    market.innerHTML = marketCard(comparison(criteria));
    for (const name of opened) {
      const panel=market.querySelector('.'+name);
      if (panel) panel.open=true;
    }
  }

  function syncRoom(form) {
    const select = form.querySelector('[data-sp-rooms]');
    const custom = select.value === ownRoom;
    const box = form.querySelector('[data-sp-custom]');
    const input = box.querySelector('input');
    box.hidden = !custom;
    input.disabled = !custom;
    input.required = custom;
    if (custom) {
      select.removeAttribute('name');
      input.name = 'room';
    } else {
      input.removeAttribute('name');
      select.name = 'room';
    }
  }

  document.addEventListener('input', event => {
    const input = event.target;
    const form = input.closest('[data-sp-form]');
    if (!form) return;
    if (input.name==='price') updatePrice(form);
    if (['nights','guests','expires'].includes(input.name) || input.hasAttribute('data-sp-custom-input')) updateMarket(form);
  });

  document.addEventListener('change', event => {
    const input = event.target;
    const form = input.closest('[data-sp-form]');
    if (!form) return;
    if (input.name==='hotelId') {
      const hotel = window.Stay.hotels.find(h=>h.id===input.value);
      form.querySelector('[data-sp-property]').innerHTML = propertySummary(hotel);
      form.querySelector('[data-sp-rooms]').innerHTML = roomOptions(hotel.id);
      form.querySelector('[data-sp-custom-input]').value = '';
      syncRoom(form);
    } else if (input.hasAttribute('data-sp-rooms')) {
      syncRoom(form);
    } else if (!['breakfast','weekend','nights','guests','expires'].includes(input.name)) {
      return;
    }
    updateMarket(form);
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-sp-step]');
    if (!button) return;
    const form = button.closest('[data-sp-form]');
    const input = form.elements.price;
    const next = Math.round((input.valueAsNumber||0)+Number(button.dataset.spStep));
    input.value = String(Math.max(1,Math.min(1000000,next)));
    updatePrice(form);
  });

  document.addEventListener('invalid', event => {
    const details = event.target.closest('[data-sp-form] details');
    if (details) details.open = true;
  }, true);

  window.PriceForm = {render};
})();
