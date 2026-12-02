import assert from 'node:assert/strict';
import test from 'node:test';
import { readVoucherDetails } from '../lib/voucher-details-input';

test('optional voucher fields remain compatible with previous offers', () => {
  assert.deepEqual(readVoucherDetails({}, '2027-06-30'), {});
  assert.deepEqual(readVoucherDetails({ validFrom: '', stayDays: [], bookingEmail: '', stayExclusions: '' }, '2027-06-30'), {});
});

test('retain only confirmed listing details, without image or OCR metadata', () => {
  const input = {
    validFrom: '2027-01-01',
    stayDays: ['thu', 'sun', 'mon'],
    stayExclusions: ' วันหยุดนักขัตฤกษ์ ',
    bookingEmail: ' reservations@example.test ',
    voucherNumber: 'PRIVATE',
    rawOcr: 'SECRET',
    voucherImage: 'ignored',
  };
  assert.deepEqual(readVoucherDetails(input, '2027-06-30'), {
    validFrom: '2027-01-01', stayDays: ['sun', 'mon', 'thu'],
    stayExclusions: 'วันหยุดนักขัตฤกษ์', bookingEmail: 'reservations@example.test',
  });
});

test('reject invalid dates, stay weekdays and booking emails', () => {
  for (const input of [
    { validFrom: '2027-07-01' }, { validFrom: '2027-02-30' }, { stayDays: ['monday'] },
    { stayDays: ['mon', 'mon'] }, { bookingEmail: 'x@example.test?subject=hello' },
    { stayExclusions: 42 }, { bookingEmail: 'x@example.test\nx@example.test' },
  ]) assert.throws(() => readVoucherDetails(input, '2027-06-30'), { status: 400 });
});
