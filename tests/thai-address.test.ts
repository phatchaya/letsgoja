import test from 'node:test';
import assert from 'node:assert/strict';
import { formatThaiAddress, parseThaiAddress } from '../lib/thai-address.ts';

test('formatThaiAddress and parseThaiAddress round-trip Bangkok address', () => {
  const input = {
    houseNo: '123/4 หมู่บ้านสุขใจ',
    soi: 'สุขุมวิท 21',
    road: 'อโศกมนตรี',
    subdistrict: 'คลองเตยเหนือ',
    district: 'วัฒนา',
    province: 'กรุงเทพมหานคร',
    postalCode: '10110',
  };
  const formatted = formatThaiAddress(input);
  assert.equal(
    formatted,
    '123/4 หมู่บ้านสุขใจ ซอยสุขุมวิท 21 ถนนอโศกมนตรี แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
  );
  assert.deepEqual(parseThaiAddress(formatted), input);
});

test('formatThaiAddress and parseThaiAddress round-trip upcountry address with moo', () => {
  const input = {
    houseNo: '88/9',
    soi: 'หมู่ 3',
    road: 'นิมมานเหมินท์',
    subdistrict: 'สุเทพ',
    district: 'เมืองเชียงใหม่',
    province: 'เชียงใหม่',
    postalCode: '50200',
  };
  const formatted = formatThaiAddress(input);
  assert.equal(
    formatted,
    '88/9 หมู่ 3 ถนนนิมมานเหมินท์ ตำบลสุเทพ อำเภอเมืองเชียงใหม่ จ.เชียงใหม่ 50200',
  );
  assert.deepEqual(parseThaiAddress(formatted), input);
});

test('formatThaiAddress avoids double-prefixing user-supplied prefixes', () => {
  const formatted = formatThaiAddress({
    houseNo: '55',
    soi: 'ซอยทองหล่อ 10',
    road: 'ถ.สุขุมวิท 55',
    subdistrict: 'แขวงคลองตันเหนือ',
    district: 'เขตวัฒนา',
    province: 'จ.กรุงเทพมหานคร',
    postalCode: '10110',
  });
  assert.equal(
    formatted,
    '55 ซอยทองหล่อ 10 ถ.สุขุมวิท 55 แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
  );
});

test('parseThaiAddress preserves legacy free-text addresses without data loss', () => {
  assert.deepEqual(parseThaiAddress('99/1 ถ.สุขุมวิท กรุงเทพฯ 10110'), {
    houseNo: '99/1',
    soi: '',
    road: 'สุขุมวิท',
    subdistrict: '',
    district: '',
    province: 'กรุงเทพฯ',
    postalCode: '10110',
  });
  assert.deepEqual(parseThaiAddress('99 กรุงเทพฯ'), {
    houseNo: '99',
    soi: '',
    road: '',
    subdistrict: '',
    district: '',
    province: 'กรุงเทพฯ',
    postalCode: '',
  });
  assert.deepEqual(parseThaiAddress(''), {
    houseNo: '',
    soi: '',
    road: '',
    subdistrict: '',
    district: '',
    province: '',
    postalCode: '',
  });
});
