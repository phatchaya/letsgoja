import assert from 'node:assert/strict';
import test from 'node:test';
import { readShipmentProof } from '../lib/shipment-proof';
import { reviewPhotoLimitBytes } from '../lib/review-photo';

const samplePng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDioAAAAASUVORK5CYII=', 'base64');
const makeRequest = (body: BodyInit, headers: Record<string, string>) =>
  new Request('https://example.test/proof', { method: 'PUT', headers, body, duplex: 'half' } as RequestInit);

test('shipment proof accepts an allowed image only when its signature matches', async () => {
  const { bytes, contentType } = await readShipmentProof(makeRequest(samplePng, { 'content-type': 'image/png' }));
  assert.equal(contentType, 'image/png');
  assert.deepEqual(Buffer.from(bytes), samplePng);
  await assert.rejects(readShipmentProof(makeRequest(samplePng, { 'content-type': 'image/jpeg' })), { status: 400 });
  await assert.rejects(readShipmentProof(makeRequest(samplePng, { 'content-type': 'application/pdf' })), { status: 415 });
});

test('shipment proof rejects both declared and streamed bodies over 20 MiB', async () => {
  const headers = { 'content-type': 'image/png' };
  await assert.rejects(readShipmentProof(makeRequest(samplePng, { ...headers, 'content-length': String(reviewPhotoLimitBytes + 1) })), { status: 413 });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(reviewPhotoLimitBytes + 1)); controller.close(); },
  });
  await assert.rejects(readShipmentProof(makeRequest(stream, headers)), { status: 413 });
});
