import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMarketplace, postMarketplace } from '../components/marketplace-api';

const snapshot = {
    hotels: [{ id: 'hotel' }], offers: [], orders: [], stores: [], notifications: [], cases: [],
    favorites: [], settings: { feeBps: 1000 }, me: null, csrf: null,
};
const html = () => new Response('<!DOCTYPE html><p>Proxy error</p>', {
    status: 502, headers: { 'content-type': 'text/html; charset=utf-8' },
});
const truncated = () => new Response('{"hotels":[{"id":"hot', {
    headers: { 'content-type': 'application/json' },
});

for (const [name, badResponse] of [['HTML', html], ['truncated JSON', truncated]] as const) {
    test('catalogue recovers from ' + name + ' on the next GET', async () => {
        let calls = 0;
        const transport: typeof fetch = async (url, init) => {
            assert.equal(url, '/api/state');
            assert.equal(init?.method, 'GET');
            return ++calls === 1 ? badResponse() : Response.json(snapshot);
        };
        assert.deepEqual(await loadMarketplace(new AbortController().signal, transport), snapshot);
        assert.equal(calls, 2);
    });
}

test('persistent malformed state fails after bounded retries with a Thai message', async () => {
    let calls = 0;
    const transport = async () => { calls++; return Response.json({}); };
    await assert.rejects(loadMarketplace(new AbortController().signal, transport), /โหลดข้อมูล/);
    assert.equal(calls, 3);
});

test('a checkout receiving unreadable confirmation is never sent twice', async () => {
    let calls = 0;
    const transport: typeof fetch = async (url, init) => {
        calls++;
        assert.equal(url, '/api/actions');
        assert.equal(init?.method, 'POST');
        assert.equal(new Headers(init?.headers).get('x-csrf-token'), 'test-token');
        return truncated();
    };
    await assert.rejects(postMarketplace('/api/actions', { action: 'checkout' }, 'test-token', transport), /ตรวจสอบ.*ก่อนทำซ้ำ/);
    assert.equal(calls, 1);
});

test('business errors keep their message and are not retried', async () => {
    const message = 'วอยเชอร์ใบนี้ถูกจองแล้ว';
    const transport = async () => Response.json({ error: message }, { status: 409 });
    await assert.rejects(postMarketplace('/api/actions', { action: 'checkout' }, null, transport), { message });
    let calls = 0;
    await assert.rejects(loadMarketplace(new AbortController().signal, async () => {
        calls++;
        return Response.json({error:'ยังไม่ได้เข้าสู่ระบบ'}, {status:401});
    }), /ยังไม่ได้เข้าสู่ระบบ/);
    assert.equal(calls, 1);
});
