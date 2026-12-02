'use strict';

// Run from any working directory: node scripts/check-mockup.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const mockup = path.resolve(__dirname, '../mockup');
const read = name => fs.readFileSync(path.join(mockup, name), 'utf8');
const context = vm.createContext({ window: {} });

for (const name of fs.readdirSync(mockup).filter(name => name.endsWith('.js'))) {
  new vm.Script(read(name), { filename: name });
}
const html = read('index.html');
assert.ok(html.includes("Let's Go Ja"));
for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  assert.ok(fs.statSync(path.join(mockup, match[1])).isFile(), match[1]);
}
vm.runInContext(read('catalog.js'), context);
const { hotels, offers, fixtureDate } = context.window.Catalog;
const imageSources = JSON.parse(read('image-sources.json'));
assert.equal(hotels.length, 10);
assert.equal(new Set(hotels.map(row => row.id)).size, hotels.length);
assert.equal(offers.length, 24);
assert.equal(new Set(offers.map(row => row.id)).size, offers.length);
const total = rows => rows.reduce((sum, row) => sum + row.qty, 0);
assert.equal(total(offers), 49);
for (const hotel of hotels) {
  assert.ok(imageSources[hotel.id]?.sourcePage, hotel.id);
  assert.ok(fs.statSync(path.join(mockup, 'images', hotel.id + '.webp')).isFile());
  assert.ok(offers.some(row => row.hotelId === hotel.id));
}
const pattaya = offers.filter(row => row.hotelId === 'movenpick');
assert.equal(total(pattaya), 10);
assert.equal(new Set(pattaya.map(row => row.seller)).size, 5);
assert.ok(offers.some(row => row.type === 'paper'));
assert.ok(offers.some(row => row.type === 'digital'));

context.window.Stay = { getOffers: () => offers, remaining: row => row.qty, state: { orders: [] } };
vm.runInContext(read('pricing-data.js'), context);
const sample = offers.find(row => row.id === 'movenpick-1');
const prices = context.window.PricingData.compare(sample.hotelId, sample.room,
  sample.nights, sample.guests, sample.breakfast, sample.weekend, sample.expires, fixtureDate(0));
assert.equal(prices.salesCount, 5);
assert.equal(prices.median, 2790);
console.log('OK: mockup files, 10 hotels / 24 offers / 49 vouchers, Pattaya 10 vouchers across 5 sellers, example median THB 2,790.');
