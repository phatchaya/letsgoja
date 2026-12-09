import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCommission } from '../lib/pricing';
import {
  decryptBankAccountNumber,
  encryptBankAccountNumber,
  maskBankAccountNumber,
  normalizeBankAccountNumber,
  signPayoutDocumentUrl,
  verifyPayoutDocumentSignature,
} from '../lib/payout-crypto';
import { getPayoutProvider } from '../lib/payout-provider';
import { canTransitionWithdrawalStatus } from '../lib/payouts';

test('commission calculation in integer satang across profit, sale, and fixed models', () => {
  // Example from specification: price 2,500 THB, cost 2,000 THB, profit 500 THB, 10% of profit = 50 THB, net = 2,450 THB
  const profit = calculateCommission({
    price: 250000,
    cost: 200000,
    quantity: 1,
    shippingFee: 0,
    commissionType: 'percentage_of_profit',
    rateBps: 1000,
  });
  assert.equal(profit.fee, 5000);
  assert.equal(profit.net, 245000);

  // Percentage of sale: 5% of 2,500 THB = 125 THB
  const sale = calculateCommission({
    price: 250000,
    cost: 200000,
    quantity: 2,
    shippingFee: 5000,
    commissionType: 'percentage_of_sale',
    rateBps: 500,
  });
  assert.equal(sale.subtotal, 500000);
  assert.equal(sale.fee, 25000);
  assert.equal(sale.net, 505000 - 25000);

  // Fixed per voucher: 100 THB per voucher x 3 = 300 THB
  const fixed = calculateCommission({
    price: 300000,
    cost: 150000,
    quantity: 3,
    shippingFee: 0,
    commissionType: 'fixed_per_voucher',
    fixedFeeSatang: 10000,
  });
  assert.equal(fixed.fee, 30000);
  assert.equal(fixed.net, 870000);
});

test('bank account encryption, masking, and normalization', () => {
  const clean = normalizeBankAccountNumber('012-345-6789');
  assert.equal(clean, '0123456789');

  const masked = maskBankAccountNumber(clean);
  assert.equal(masked.last4, '6789');
  assert.ok(!masked.masked.includes('012'));
  assert.ok(masked.masked.endsWith('6789'));

  const secret = 'test-payout-secret-key-at-least-32-chars!!';
  const sealed = encryptBankAccountNumber(clean, secret);
  assert.ok(!sealed.includes(clean));
  assert.equal(decryptBankAccountNumber(sealed, secret), clean);

  assert.throws(() => normalizeBankAccountNumber('1234'), /8–20/);
});

test('signed payout document URL rejects tampering and expiration', () => {
  const secret = 'test-signing-secret-key-value-32chars!';
  const now = 1_700_000_000_000;
  const signed = signPayoutDocumentUrl('payout-proof', 'wd-123', 300, secret, now);
  const url = new URL('https://example.com' + signed);
  const exp = url.searchParams.get('exp');
  const sig = url.searchParams.get('sig');

  assert.equal(verifyPayoutDocumentSignature('payout-proof', 'wd-123', exp, sig, secret, now + 60_000), true);
  assert.equal(verifyPayoutDocumentSignature('payout-proof', 'wd-999', exp, sig, secret, now + 60_000), false);
  assert.equal(verifyPayoutDocumentSignature('payout-proof', 'wd-123', exp, sig, secret, now + 400_000), false);
});

test('withdrawal state machine enforces valid transitions and paid finality', () => {
  assert.equal(canTransitionWithdrawalStatus('requested', 'approved'), true);
  assert.equal(canTransitionWithdrawalStatus('requested', 'cancelled'), true);
  assert.equal(canTransitionWithdrawalStatus('requested', 'rejected'), true);
  assert.equal(canTransitionWithdrawalStatus('requested', 'paid'), false);
  assert.equal(canTransitionWithdrawalStatus('approved', 'processing'), true);
  assert.equal(canTransitionWithdrawalStatus('approved', 'rejected'), true);
  assert.equal(canTransitionWithdrawalStatus('processing', 'paid'), true);
  assert.equal(canTransitionWithdrawalStatus('processing', 'failed'), true);
  assert.equal(canTransitionWithdrawalStatus('processing', 'rejected'), false);
  assert.equal(canTransitionWithdrawalStatus('paid', 'failed'), false);
  assert.equal(canTransitionWithdrawalStatus('paid', 'cancelled'), false);
});

test('payout provider supports manual now and fails closed on automatic stub', async () => {
  const manual = getPayoutProvider('manual');
  const res = await manual.initiatePayout({
    withdrawalId: 'wd-1',
    referenceNo: 'WD-20261209-ABC123',
    storeId: 'store-1',
    amountSatang: 100000,
    netAmountSatang: 100000,
    bankCode: 'KBANK',
    bankName: 'KBANK',
    accountName: 'Agency Co',
    accountNumberMasked: 'xxx-xx-1234',
    isLive: false,
  });
  assert.equal(res.accepted, true);
  assert.equal(res.status, 'processing');

  const auto = getPayoutProvider('automatic');
  await assert.rejects(
    () =>
      auto.initiatePayout({
        withdrawalId: 'wd-2',
        referenceNo: 'WD-2',
        storeId: 'store-1',
        amountSatang: 100000,
        netAmountSatang: 100000,
        bankCode: 'KBANK',
        bankName: 'KBANK',
        accountName: 'Agency Co',
        accountNumberMasked: 'xxx-xx-1234',
        isLive: false,
      }),
    /Automatic Payout/,
  );
});
