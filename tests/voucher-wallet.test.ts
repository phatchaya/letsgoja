import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getBangkokTodayIso,
  getOrderUsageSummary,
  getOrderVoucherExpiry,
  getWalletCounts,
  getWalletDisplayStatus,
  getWalletTab,
  parseIsoDate,
  sortWalletOrders,
  type WalletOrderLike,
} from '../lib/voucher-wallet';

const fixedNow = new Date('2026-12-09T04:00:00Z'); // 2026-12-09 11:00 Asia/Bangkok

test('parseIsoDate validates strict YYYY-MM-DD calendar dates', () => {
  assert.equal(parseIsoDate('2026-12-09'), '2026-12-09');
  assert.equal(parseIsoDate(' 2027-01-15 '), '2027-01-15');
  assert.equal(parseIsoDate('2026-02-30'), null);
  assert.equal(parseIsoDate('2026-13-01'), null);
  assert.equal(parseIsoDate(''), null);
  assert.equal(parseIsoDate(null), null);
  assert.equal(parseIsoDate('not-a-date'), null);
});

test('getBangkokTodayIso respects Asia/Bangkok timezone boundary', () => {
  // 2026-12-09T18:00:00Z is 2026-12-10 01:00 in Bangkok
  assert.equal(getBangkokTodayIso(new Date('2026-12-09T18:00:00Z')), '2026-12-10');
});

test('getOrderVoucherExpiry computes Asia/Bangkok severity boundaries accurately', () => {
  const normal = getOrderVoucherExpiry({ snapshot: { expires: '2027-01-09' } }, fixedNow); // 31 days
  assert.equal(normal.daysRemaining, 31);
  assert.equal(normal.severity, 'normal');
  assert.equal(normal.isExpired, false);

  const warn30 = getOrderVoucherExpiry({ snapshot: { expires: '2027-01-08' } }, fixedNow); // 30 days
  assert.equal(warn30.daysRemaining, 30);
  assert.equal(warn30.severity, 'warning');

  const warn8 = getOrderVoucherExpiry({ snapshot: { expires: '2026-12-17' } }, fixedNow); // 8 days
  assert.equal(warn8.daysRemaining, 8);
  assert.equal(warn8.severity, 'warning');

  const crit7 = getOrderVoucherExpiry({ snapshot: { expires: '2026-12-16' } }, fixedNow); // 7 days
  assert.equal(crit7.daysRemaining, 7);
  assert.equal(crit7.severity, 'critical');

  const crit0 = getOrderVoucherExpiry({ snapshot: { expires: '2026-12-09' } }, fixedNow); // 0 days
  assert.equal(crit0.daysRemaining, 0);
  assert.equal(crit0.severity, 'critical');
  assert.equal(crit0.isExpired, false);

  const expired = getOrderVoucherExpiry({ snapshot: { expires: '2026-12-08' } }, fixedNow); // -1 day
  assert.equal(expired.daysRemaining, -1);
  assert.equal(expired.severity, 'expired');
  assert.equal(expired.isExpired, true);

  const unknown = getOrderVoucherExpiry({ snapshot: {} }, fixedNow);
  assert.equal(unknown.earliestExpires, null);
  assert.equal(unknown.severity, 'unknown');
  assert.equal(unknown.isExpired, false);
});

test('getOrderVoucherExpiry preserves distinct lot expiry dates without collapsing them', () => {
  const multiLot = getOrderVoucherExpiry(
    {
      snapshot: { expires: '2026-12-01' },
      lots: [
        { offerId: 'off-1', quantity: 1, expires: '2026-12-01' }, // already past
        { offerId: 'off-2', quantity: 2, expires: '2026-12-20' }, // still valid (+11 days)
      ],
    },
    fixedNow,
  );
  assert.equal(multiLot.hasMultipleExpiryDates, true);
  assert.deepEqual(multiLot.lotDates, ['2026-12-01', '2026-12-20']);
  assert.equal(multiLot.earliestExpires, '2026-12-01');
  assert.equal(multiLot.latestExpires, '2026-12-20');
  // Not expired while at least one lot in the order is still valid
  assert.equal(multiLot.isExpired, false);

  const allLotsExpired = getOrderVoucherExpiry(
    {
      snapshot: { expires: '2026-12-01' },
      lots: [
        { offerId: 'off-1', quantity: 1, expires: '2026-12-01' },
        { offerId: 'off-2', quantity: 2, expires: '2026-12-08' },
      ],
    },
    fixedNow,
  );
  assert.equal(allLotsExpired.isExpired, true);
  assert.equal(allLotsExpired.severity, 'expired');
});

test('getWalletTab and getWalletDisplayStatus classify all order statuses and derived expiry', () => {
  const receivedActive: WalletOrderLike = {
    id: 'ord-1',
    status: 'received',
    quantity: 2,
    createdAt: '2026-12-01T00:00:00Z',
    snapshot: { expires: '2027-01-15' },
  };
  assert.equal(getWalletTab(receivedActive, fixedNow), 'received');
  assert.equal(getWalletDisplayStatus(receivedActive, fixedNow).code, 'received');

  const receivedExpired: WalletOrderLike = {
    id: 'ord-2',
    status: 'received',
    quantity: 1,
    createdAt: '2026-12-01T00:00:00Z',
    snapshot: { expires: '2026-12-01' },
  };
  assert.equal(getWalletTab(receivedExpired, fixedNow), 'history');
  assert.equal(getWalletDisplayStatus(receivedExpired, fixedNow).code, 'voucher_expired');
  assert.equal(getWalletDisplayStatus(receivedExpired, fixedNow).label, 'วอยเชอร์หมดอายุ');

  const paymentExpired: WalletOrderLike = {
    id: 'ord-3',
    status: 'expired',
    quantity: 3,
    createdAt: '2026-12-01T00:00:00Z',
    snapshot: { expires: '2027-01-15' },
  };
  assert.equal(getWalletTab(paymentExpired, fixedNow), 'history');
  assert.equal(getWalletDisplayStatus(paymentExpired, fixedNow).code, 'expired');
  assert.equal(getWalletDisplayStatus(paymentExpired, fixedNow).label, 'หมดเวลาชำระเงิน');

  assert.equal(getWalletTab({ status: 'paid', quantity: 1 }, fixedNow), 'pending_delivery');
  assert.equal(getWalletTab({ status: 'sent', quantity: 1 }, fixedNow), 'pending_delivery');
  assert.equal(getWalletTab({ status: 'reserved', quantity: 1 }, fixedNow), 'pending_payment');
  assert.equal(getWalletTab({ status: 'payment_review', quantity: 1 }, fixedNow), 'pending_payment');
  assert.equal(getWalletTab({ status: 'cancelled', quantity: 1 }, fixedNow), 'history');
  assert.equal(getWalletTab({ status: 'refunded', quantity: 1 }, fixedNow), 'history');
});

test('getWalletCounts separates voucher quantity from order counts without double counting', () => {
  const counts = getWalletCounts(
    [
      { status: 'received', quantity: 2, snapshot: { expires: '2027-02-01' } },
      { status: 'received', quantity: 3, snapshot: { expires: '2027-03-01' } },
      { status: 'received', quantity: 4, snapshot: { expires: '2026-11-01' } }, // expired -> history
      { status: 'paid', quantity: 2, snapshot: { expires: '2027-02-01' } },
      { status: 'sent', quantity: 5, snapshot: { expires: '2027-02-01' } },
      { status: 'reserved', quantity: 1, snapshot: { expires: '2027-02-01' } },
      { status: 'payment_review', quantity: 2, snapshot: { expires: '2027-02-01' } },
      { status: 'cancelled', quantity: 2, snapshot: { expires: '2027-02-01' } },
    ],
    fixedNow,
  );
  assert.deepEqual(counts, {
    receivedVouchers: 5,
    receivedOrders: 2,
    pendingDeliveryOrders: 2,
    pendingPaymentOrders: 2,
    historyOrders: 2,
  });
});

test('sortWalletOrders puts earliest expiry first and unknown expiry last', () => {
  const orders: WalletOrderLike[] = [
    { id: 'no-exp', status: 'received', quantity: 1, createdAt: '2026-12-08T00:00:00Z', snapshot: {} },
    { id: 'later', status: 'received', quantity: 1, createdAt: '2026-12-07T00:00:00Z', snapshot: { expires: '2027-05-01' } },
    { id: 'sooner', status: 'received', quantity: 1, createdAt: '2026-12-06T00:00:00Z', snapshot: { expires: '2027-01-10' } },
  ];
  assert.deepEqual(
    sortWalletOrders(orders, 'expiry_asc', fixedNow).map((o) => o.id),
    ['sooner', 'later', 'no-exp'],
  );
  assert.deepEqual(
    sortWalletOrders(orders, 'created_desc', fixedNow).map((o) => o.id),
    ['no-exp', 'later', 'sooner'],
  );
});

test('buyer self-mark usage handles full use, partial use, undo and counts', () => {
  const allUsed: WalletOrderLike = {
    id: 'used-all',
    status: 'received',
    quantity: 2,
    createdAt: '2026-12-01T00:00:00Z',
    snapshot: { expires: '2027-02-01' },
    delivery: {
      units: [{ buyerUsedAt: '2026-12-05T10:00:00Z' }, { buyerUsedAt: '2026-12-06T10:00:00Z' }],
    },
  };
  assert.equal(getOrderUsageSummary(allUsed).allUsed, true);
  assert.equal(getOrderUsageSummary(allUsed).remainingCount, 0);
  assert.equal(getWalletTab(allUsed, fixedNow), 'history');
  assert.equal(getWalletDisplayStatus(allUsed, fixedNow).code, 'buyer_used');
  assert.equal(getWalletDisplayStatus(allUsed, fixedNow).label, 'ใช้งานแล้ว');

  const partialUsed: WalletOrderLike = {
    id: 'used-partial',
    status: 'received',
    quantity: 3,
    createdAt: '2026-12-02T00:00:00Z',
    snapshot: { expires: '2027-02-01' },
    delivery: {
      units: [
        { buyerUsedAt: '2026-12-05T10:00:00Z' },
        { buyerUsedAt: null },
        { buyerUsedAt: null },
      ],
    },
  };
  assert.equal(getOrderUsageSummary(partialUsed).partiallyUsed, true);
  assert.equal(getOrderUsageSummary(partialUsed).remainingCount, 2);
  assert.equal(getWalletTab(partialUsed, fixedNow), 'received');
  assert.equal(getWalletDisplayStatus(partialUsed, fixedNow).label, 'ใช้แล้ว 1 / 3 ใบ');

  const unmarkedUndo: WalletOrderLike = {
    ...allUsed,
    delivery: { units: [{ buyerUsedAt: null }, { buyerUsedAt: null }] },
  };
  assert.equal(getWalletTab(unmarkedUndo, fixedNow), 'received');
  assert.equal(getWalletDisplayStatus(unmarkedUndo, fixedNow).label, 'ได้รับวอยเชอร์แล้ว');

  const counts = getWalletCounts([allUsed, partialUsed], fixedNow);
  assert.equal(counts.receivedOrders, 1);
  assert.equal(counts.receivedVouchers, 2);
  assert.equal(counts.historyOrders, 1);
});
