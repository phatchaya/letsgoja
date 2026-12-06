import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVoucherBatch, readVoucherBatch, voucherSlot, verifyVoucherObjects } from '../lib/voucher-files';
import { voucherFileLimitMB } from '../lib/voucher-file-format';
import { validateReviewPhoto } from '../lib/review-photo';

const secret = 'test-secret-that-is-long-enough-for-the-fixture';

test('voucher and review images accept 20 MiB while PDFs retain 10 MiB', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(voucherFileLimitMB(type), 20);
  }
  assert.equal(voucherFileLimitMB('application/pdf'), 10);
  assert.equal(voucherFileLimitMB('image/svg+xml'), undefined);
  const max = 20 * 1024 * 1024;
  const jpeg = new Uint8Array(max + 1);
  jpeg.set([0xff, 0xd8, 0xff]);
  assert.equal(validateReviewPhoto('image/jpeg', jpeg.subarray(0, max), 20), 'image/jpeg');
  assert.throws(() => validateReviewPhoto('image/jpeg', jpeg, 20), /20 MB/);
  assert.equal(validateReviewPhoto('image/jpeg', jpeg.subarray(0, max)), 'image/jpeg');
  assert.throws(() => validateReviewPhoto('image/jpeg', jpeg), /20 MB/);
});

test('five vouchers authorize slots 1 to 5 and the token is bound to the seller', () => {
  const token = createVoucherBatch('seller', 'offer-existing', 5, secret);
  const batch = readVoucherBatch(token, 'seller', secret);
  assert.equal(batch.offerId, 'offer-existing');
  assert.equal(batch.quantity, 5);
  assert.equal(voucherSlot('5', batch.quantity), 5);
  assert.throws(() => voucherSlot('6', batch.quantity));
  assert.throws(() => voucherSlot('0', batch.quantity));
  assert.throws(() => readVoucherBatch(token, 'other-seller', secret));
  assert.throws(() => readVoucherBatch(token + 'a', 'seller', secret));
  assert.throws(() => readVoucherBatch(token, 'seller', secret, Date.now() + 24 * 3600000));
});

test('saving requires exactly five distinct uploaded voucher files', () => {
  const prefix = 'voucher-files/test/';
  const objects = Array.from({length: 5}, (_, i) => ({key: prefix + (i + 1), etag: 'file-' + i}));
  assert.doesNotThrow(() => verifyVoucherObjects(objects, prefix, 5));
  assert.throws(() => verifyVoucherObjects(objects.slice(0, 4), prefix, 5));
  assert.throws(() => verifyVoucherObjects([...objects, { key: prefix + '6', etag: 'extra' }], prefix, 5));
  assert.throws(() => verifyVoucherObjects([...objects.slice(0, 4), { key: prefix + '5', etag: objects[0].etag }], prefix, 5));
  assert.throws(() => verifyVoucherObjects([...objects.slice(0, 4), { key: prefix + '6', etag: 'wrong-slot' }], prefix, 5));
});
