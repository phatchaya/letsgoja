import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVoucherText } from '../lib/voucher-import';

const hotels = [
  { id: 'bangsaen', name: 'Amari Bangsaen', thai: 'อมารี บางแสน' },
  { id: 'pattaya', name: 'Amari Pattaya', thai: 'อมารี พัทยา' },
];

test('extracts the listing details from the photographed voucher without its identifying details', () => {
  const result = parseVoucherText(`
GIFT VOUCHER
Amari Bangsaen
No. CX 1126-456
Amari Bangsaen is delighted to present this gift voucher to
Khun Demo Recipient (Page: Private Example)
You are entitled to
Deluxe Garden View at Amari Bangsaen for one night including breakfast for two persons
Terms & Conditions:
• Valid from 01 January 2027 to 30 JUNE 2027
• Valid for stays from Sunday to Thursday (weekends, public holidays, long weekends, Bangsaen events, and festive seasons are excluded)
• Accommodation is subject to availability at the time of booking; advance booking with a credit card guarantee is required
• This voucher is non-refundable, non-exchangeable for cash, and cannot be combined with any other promotions
• Please note that the validity of this e-voucher is fixed and cannot be extended under any circumstances
• Each voucher is valid for one-time use only
• Guests must present the original voucher upon check-in; copies will not be accepted
• If the voucher is not presented at check-in, the Best Available Rate will apply, and the voucher can be used for a future stay
• The hotel reserves the right to change the terms and conditions without prior notice
• To make a reservation, please send an email to: reservations.bangsaen@example.com
Authorised Signature
  `, hotels);
  assert.equal(result.hotelId, 'bangsaen');
  assert.equal(result.room, 'Deluxe Garden View');
  assert.equal(result.nights, 1);
  assert.equal(result.guests, 2);
  assert.equal(result.breakfast, true);
  assert.equal(result.weekend, false);
  assert.equal(result.validFrom, '2027-01-01');
  assert.equal(result.expires, '2027-06-30');
  assert.deepEqual(result.stayDays, ['sun', 'mon', 'tue', 'wed', 'thu']);
  assert.match(result.stayExclusions ?? '', /วันหยุดนักขัตฤกษ์.*วันหยุดยาว.*งานกิจกรรม.*เทศกาล/);
  assert.equal(result.bookingEmail, 'reservations.bangsaen@example.com');
  assert.match(result.bookingNotice ?? '', /ขึ้นอยู่กับห้องว่าง.*จองล่วงหน้า.*รับประกันด้วยบัตรเครดิต/);
  assert.match(result.terms ?? '', /ใช้ได้ครั้งเดียว/);
  assert.match(result.terms ?? '', /แสดงวอยเชอร์ต้นฉบับ/);
  assert.match(result.terms ?? '', /อัตราราคาห้องพัก ณ วันเข้าพัก/);
  assert.equal(result.transfer, undefined);
  assert.doesNotMatch(JSON.stringify(result), /1126-456|Demo Recipient|Private Example|Signature/);
});

test('handles Thai hotel, explicit room, people, dates, stay days and booking rules', () => {
  const result = parseVoucherText(`
อมารี บางแสน
ประเภทห้อง: Deluxe Garden View
พัก ๑ คืน สำหรับผู้เข้าพัก ๒ ท่าน ไม่รวมอาหารเช้า
ใช้ได้ตั้งแต่ ๑ มกราคม ๒๕๗๐ ถึง ๓๐ มิ.ย. ๒๕๗๐
เข้าพักได้เฉพาะวันอาทิตย์ถึงวันพฤหัสบดี ยกเว้นวันหยุดนักขัตฤกษ์
กรุณาจองล่วงหน้า โดยขึ้นอยู่กับห้องว่าง
จองผ่านอีเมล: reservation@example.com
ไม่สามารถโอนสิทธิ์ได้
  `, hotels);
  assert.equal(result.hotelId, 'bangsaen');
  assert.equal(result.room, 'Deluxe Garden View');
  assert.equal(result.nights, 1);
  assert.equal(result.guests, 2);
  assert.equal(result.breakfast, false);
  assert.equal(result.validFrom, '2027-01-01');
  assert.equal(result.expires, '2027-06-30');
  assert.deepEqual(result.stayDays, ['sun', 'mon', 'tue', 'wed', 'thu']);
  assert.equal(result.weekend, false);
  assert.equal(result.stayExclusions, 'วันหยุดนักขัตฤกษ์');
  assert.equal(result.bookingEmail, 'reservation@example.com');
  assert.equal(result.transfer, 'ไม่สามารถโอนสิทธิ์ได้');
});

test('plain text and nonmatching Hotel names cannot cause accidental suggestions', () => {
  assert.deepEqual(parseVoucherText('Khun Demo\nSignature\nCode 12345\nPattaya\nAmari\nsample@example.com', hotels), {});
  assert.equal(parseVoucherText('Amari PattayaXYZ Gift Voucher', hotels).hotelId, undefined);
  assert.equal(parseVoucherText('Amari Pattaya\nAmari Bangsaen\nGift Voucher', hotels).hotelId, undefined);
});

test('production demo hotel labels still match the printed voucher', () => {
  const demo = { id:'webdemo-amari-bangsaen', name:'[DEMO] Amari Bangsaen', thai:'[สาธิต] อมารี บางแสน' };
  const text = 'Amari Bangsaen\nYou are entitled to Deluxe Garden View at Amari Bangsaen for one night';
  const result = parseVoucherText(text, [demo]);
  assert.equal(result.hotelId, demo.id);
  assert.equal(result.room, 'Deluxe Garden View');
  assert.equal(parseVoucherText('อมารี บางแสน', [demo]).hotelId, demo.id);
  assert.equal(parseVoucherText(text, [{ ...demo, id: 'another-hotel' }]).hotelId, undefined);
});

test('withholds ambiguous and invalid date ranges and unrelated booking days', () => {
  const result = parseVoucherText(`
Issued on 01 January 2027
Use for booking office hours Sunday to Thursday
Valid from 03/04/2027 to 05/06/2027
  `, hotels);
  assert.equal(result.validFrom, undefined);
  assert.equal(result.expires, undefined);
  assert.equal(result.stayDays, undefined);
  assert.equal(result.weekend, undefined);
  assert.equal(parseVoucherText('Valid from 31 February 2027 to 30 January 2027', hotels).expires, undefined);
  assert.equal(parseVoucherText('Valid from 1 June 2027 to 1 January 2027', hotels).validFrom, undefined);
});

test('handles OCR line breaks and confirms only explicit Saturday exclusions', () => {
  const text = `
GIFT VOUCHER
AMARI BANG SAEN
You are entitled to Deluxe Garden View at Amari
Bang Saen for 1 night including breakfast for
2 persons.
Valid from   01 January 2027 – 30 JUNE 2027
Valid for stays from Sunday to Thursday (weekends, public holidays,
long weekends, Bangsaen events, and festive seasons are excluded)
To make a reservation, please send an email to: reservations.bangsaen @ example.com
  `;
  const result = parseVoucherText(text, hotels);
  assert.equal(result.hotelId, 'bangsaen');
  assert.equal(result.room, 'Deluxe Garden View');
  assert.equal(result.nights, 1);
  assert.equal(result.guests, 2);
  assert.equal(result.validFrom, '2027-01-01');
  assert.deepEqual(result.stayDays, ['sun', 'mon', 'tue', 'wed', 'thu']);
  assert.equal(result.weekend, false);
  assert.equal(result.bookingEmail, 'reservations.bangsaen@example.com');
  assert.deepEqual(parseVoucherText('Invalid Sunday to Thursday', hotels), {});
  assert.equal(parseVoucherText('Exclude long weekends.', hotels).stayExclusions, 'วันหยุดยาว');
});
