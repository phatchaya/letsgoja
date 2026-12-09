import test from 'node:test';
import assert from 'node:assert/strict';
import { getTrackingUrl, isPresetCarrier, THAI_CARRIERS } from '../lib/shipping.ts';

test('isPresetCarrier identifies preset carriers accurately', () => {
  for (const item of THAI_CARRIERS) {
    assert.equal(isPresetCarrier(item.value), true);
  }
  assert.equal(isPresetCarrier('ขนส่งจำลอง'), false);
  assert.equal(isPresetCarrier(''), false);
  assert.equal(isPresetCarrier(null), false);
});

test('getTrackingUrl resolves tracking URLs for Thai carriers and keyword matches', () => {
  assert.equal(
    getTrackingUrl('ไปรษณีย์ไทย (EMS / ลงทะเบียน)', 'EF123456789TH'),
    'https://track.thailandpost.co.th/?trackNumber=EF123456789TH',
  );
  assert.equal(
    getTrackingUrl('ไปรษณีย์ไทย EMS', 'EF999TH'),
    'https://track.thailandpost.co.th/?trackNumber=EF999TH',
  );
  assert.equal(
    getTrackingUrl('Flash Express', 'TH12345'),
    'https://www.flashexpress.co.th/fle/tracking?se=TH12345',
  );
  assert.equal(
    getTrackingUrl('Kerry Express', 'KEX99'),
    'https://th.kex-express.com/th/track/?track=KEX99',
  );
  assert.equal(
    getTrackingUrl('J&T Express', 'JT001'),
    'https://www.jtexpress.co.th/service/track',
  );
  assert.equal(
    getTrackingUrl('SPX', 'SPX001'),
    'https://spx.co.th/track?SPX001',
  );
  assert.equal(getTrackingUrl('GrabExpress / LINE MAN (ส่งด่วน)', 'GRAB1'), null);
  assert.equal(getTrackingUrl('ขนส่งจำลอง', 'DEMO-1'), null);
  assert.equal(getTrackingUrl('Flash Express', ''), null);
});
