(() => {
  'use strict';

  const DAY_MS = 86400000;
  const BANGKOK_OFFSET_MS = 7 * 3600000;
  const WINDOW_DAYS = 60;
  const THAI_MONTHS = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];

  // Illustrative completed sales, separate from catalog stock, orders and seller balances.
  // Dates are relative to the first visit, so a new copy has sample history and existing examples age out.
  const historyExamples = [
    ['movenpick-1', 'HelloWorld',     2690, -36],
    ['movenpick-1', 'ออกไปสักวัน',    2790, -28],
    ['movenpick-1', 'กระเป๋าสองใบ',   2890, -20],
    ['movenpick-1', 'HelloWorld',     2790, -14],
    ['movenpick-1', 'ออกไปสักวัน',    2990, -5],
    ['movenpick-2', 'ออกไปสักวัน',    3090, -24],
    ['movenpick-2', 'กระเป๋าสองใบ',   3190, -10],
    ['amari-phuket-1', 'ทะเลข้างทาง', 2990, -18]
  ];

  const normalize = value => String(value ?? '').normalize('NFKC').trim()
    .replace(/\s+/g, ' ').toLocaleLowerCase('th');

  // A day index allows inclusive Bangkok-date comparisons without depending on the device zone.
  function bangkokDay(instant) {
    const timestamp = new Date(instant).getTime();
    return Number.isFinite(timestamp) ? Math.floor((timestamp + BANGKOK_OFFSET_MS) / DAY_MS) : NaN;
  }

  function voucherDay(value) {
    const raw = String(value ?? '').trim().replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c)));
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    const thai = /^(\d{1,2})\s+(\S+)\s+(\d{4})$/.exec(raw);
    if (!iso && !thai) return NaN;
    const year = iso ? +iso[1] : +thai[3] - 543;
    const month = iso ? +iso[2] - 1 : THAI_MONTHS.indexOf(thai[2]);
    const day = iso ? +iso[3] : +thai[1];
    const time = new Date(Date.UTC(year, month, day));
    if (time.getUTCFullYear() !== year || time.getUTCMonth() !== month || time.getUTCDate() !== day) return NaN;
    return time.getTime() / DAY_MS;
  }

  function expiryBand(expires, asOfDay) {
    if (expires == null || expires === '') return 'any';
    const daysLeft = voucherDay(expires) - asOfDay;
    if (!Number.isFinite(daysLeft)) return 'invalid';
    if (daysLeft < 0) return 'expired';
    return daysLeft <= 30 ? 'near' : 'standard';
  }

  function compatibleExpiry(candidateExpiry, referenceBand, asOfDay) {
    const band = expiryBand(candidateExpiry, asOfDay);
    return (band === 'near' || band === 'standard') && (referenceBand === 'any' || band === referenceBand);
  }

  function rooms(hotelId) {
    const names = new Map();
    for (const item of window.Stay.getOffers()) {
      if (item.hotelId !== hotelId) continue;
      const key = normalize(item.room);
      if (key && !names.has(key)) names.set(key, item.room);
    }
    return [...names.values()];
  }

  function salesHistory() {
    const seeds = historyExamples.map(([offerId, seller, price, daysFromStart]) => {
      const date = window.Catalog.fixtureDate(daysFromStart).toISOString().slice(0, 10);
      return {
        offer: window.Catalog.offers.find(item => item.id === offerId),
        seller, price, date, bought: date, qty: 1, simulated: true
      };
    });
    const completed = window.Stay.state.orders.filter(order => order.status === 'received' && order.received);
    const local = completed.map(order => {
      const qty = order.qty ?? 1;
      return {
        // The listing snapshot preserves what was bought even if the seller edits the active offer.
        offer: order.offer,
        seller: order.offer?.seller,
        price: Number(order.total) / qty,
        date: order.received,
        bought: order.created || order.received,
        qty,
        simulated: false
      };
    });
    return seeds.concat(local);
  }

  function midpoint(sales, count) {
    const prices = [...sales].sort((a, b) => a.price - b.price);
    const left = Math.floor((count + 1) / 2);
    const right = Math.floor((count + 2) / 2);
    let seen = 0;
    let lower;
    for (const sale of prices) {
      seen += sale.qty;
      if (lower === undefined && seen >= left) lower = sale.price;
      if (seen >= right) return (lower + sale.price) / 2;
    }
    return null;
  }

  function compare(hotelId, room, nights, guests, breakfast, weekend, expires = '', now = new Date()) {
    const day = bangkokDay(now);
    const band = expiryBand(expires, day);
    const roomKey = normalize(room);
    const matches = offer => offer && hotelId && roomKey && offer.hotelId === hotelId &&
      normalize(offer.room) === roomKey && Number(offer.nights) === Number(nights) &&
      Number(offer.guests) === Number(guests) && offer.breakfast === breakfast && offer.weekend === weekend;

    const offers = [];
    for (const offer of window.Stay.getOffers()) {
      if (!matches(offer) || !compatibleExpiry(offer.expires, band, day)) continue;
      const price = Number(offer.price);
      const remaining = window.Stay.remaining(offer);
      if (remaining > 0 && Number.isFinite(price) && price > 0) offers.push({ ...offer, price, remaining });
    }
    offers.sort((a, b) => a.price - b.price);

    const sales = salesHistory().filter(sale => {
      if (!matches(sale.offer) || !normalize(sale.seller) || !Number.isFinite(sale.price) || sale.price <= 0 ||
          !Number.isSafeInteger(sale.qty) || sale.qty < 1) return false;
      const receivedDay = bangkokDay(sale.date);
      const boughtDay = bangkokDay(sale.bought);
      const age = day - receivedDay;
      // Expiry affects willingness to pay at purchase, not when we run the comparison.
      return age >= 0 && age < WINDOW_DAYS && boughtDay <= receivedDay &&
        compatibleExpiry(sale.offer.expires, band, boughtDay);
    }).sort((a, b) => new Date(b.date) - new Date(a.date));

    const salesCount = sales.reduce((sum, sale) => sum + sale.qty, 0);
    const sellerCount = new Set(sales.map(sale => normalize(sale.seller))).size;
    return {
      offers, low: offers[0]?.price ?? null, high: offers.at(-1)?.price ?? null,
      salesCount, sellerCount, median: salesCount >= 5 && sellerCount >= 2 ? midpoint(sales, salesCount) : null,
      sales, hasDemoHistory: sales.some(sale => sale.simulated), windowDays: WINDOW_DAYS, expiryBand: band
    };
  }

  window.PricingData = { compare, rooms };
})();
