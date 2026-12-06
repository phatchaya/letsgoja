import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { validateReviewPhoto } from '../lib/review-photo';

test('accepts a JPEG signature and rejects mismatched or oversized files', () => {
  assert.equal(validateReviewPhoto('image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), 'image/jpeg');
  assert.throws(() => validateReviewPhoto('image/png', new Uint8Array([0xff, 0xd8, 0xff, 0xd9])));
  assert.throws(() => validateReviewPhoto('image/jpeg', new Uint8Array(20 * 1024 * 1024 + 1)));
});
