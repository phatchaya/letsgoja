import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

test('Manual Payout System integration: balances, ledger, bank verification, withdrawals, refunds, disputes, and isolation', { timeout: 90000 }, async t => {
  const appUrl = new URL(process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55422/postgres');
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(appUrl.hostname));
  assert.equal(appUrl.port, '55422');
  const adminPool = new pg.Pool({ connectionString: appUrl.toString(), connectionTimeoutMillis: 5000 });
  const database = 'letsgoja_test';
  try {
    const exists = await adminPool.query('select 1 from pg_database where datname=$1', [database]);
    if (!exists.rowCount) await adminPool.query('create database letsgoja_test');
  } finally {
    await adminPool.end();
  }
  appUrl.pathname = '/' + database;
  process.env.DATABASE_URL = appUrl.toString();

  const { pool, query } = await import('../lib/db');
  const { migrate } = await import('../scripts/migrate');
  const { seed } = await import('../scripts/seed');
  const { mutate } = await import('../lib/marketplace');
  const { getPartnerPayoutSummary, getAdminPayoutDashboard, runPayoutScheduledJobs } = await import('../lib/payouts');

  const buyer: any = { id: 'buyer', role: 'buyer' };
  const seller: any = { id: 'seller', role: 'seller' };
  const seller2: any = { id: 'seller2', role: 'seller' };
  const admin: any = { id: 'admin', role: 'admin' };

  async function buyPayDeliver(receive = true, offerId = 'movenpick-1') {
    const { orderId } = await mutate('checkout', { offerId, quantity: 1, address: '99 กทม.' }, buyer);
    await mutate('order.pay', { orderId }, buyer);
    const units = (await query("select id from voucher_units where order_id=$1 order by id", [orderId])).rows;
    const codes = units.map((_: any, i: number) => `VCH-${orderId.slice(-6)}-${i}-${Math.random().toString(36).slice(2, 6)}`);
    await mutate('order.send', { orderId, codes }, seller);
    if (receive) await mutate('order.receive', { orderId }, buyer);
    return orderId as string;
  }

  try {
    await query('drop schema public cascade');
    await query('create schema public');
    await migrate();
    await seed();
    // Ensure agency store is approved agency and disable bank change lock only after testing it
    await query("update stores set type='agency', status='approved' where id='agency'");
    await query(
      "insert into users(id, email, password_hash, name, role) values('seller2', 's2@test.local', 'hash', 'Agency Two User', 'seller') on conflict do nothing",
    );
    await query(
      "insert into stores(id, owner_id, name, type, status) values('agency2', 'seller2', 'Agency Two', 'agency', 'approved') on conflict do nothing",
    );
    await query("update offers set status='approved', quantity=10 where id='movenpick-1'");

    await t.test('payment -> pending balance, delivery + buyer receive -> single available release, ledger reconciliation matches', async () => {
      const orderId = await buyPayDeliver(false);
      let partner = await getPartnerPayoutSummary(seller);
      const order = (await query('select total, fee, net from orders where id=$1', [orderId])).rows[0];

      assert.equal(partner.balance.pending, Number(order.net));
      assert.equal(partner.balance.available, 0);

      await mutate('order.receive', { orderId }, buyer);
      // Re-calling receive must NOT release balance twice
      await mutate('order.receive', { orderId }, buyer);

      partner = await getPartnerPayoutSummary(seller);
      assert.equal(partner.balance.pending, 0);
      assert.equal(partner.balance.available, Number(order.net));

      const adminDash = await getAdminPayoutDashboard(admin);
      assert.equal(adminDash.reconciliation.balanced, true);
    });

    await t.test('bank verification, lock on bank change, withdrawal validations & concurrent prevention', async () => {
      // Cannot withdraw before adding/verifying bank account
      await assert.rejects(
        () => mutate('partner.withdrawal.create', { amount: 100000, idempotencyKey: 'no-bank' }, seller),
        /บัญชีธนาคาร/,
      );

      // Add bank account and verify
      const savedBank = await mutate(
        'partner.bank.save',
        { bankCode: 'KBANK', accountName: 'บจก. เอเจนซี่ทดสอบ', accountNumber: '0123456789', proofKey: 'payout-docs/bank/test-1' },
        seller,
      );
      await mutate('admin.bank.review', { bankAccountId: savedBank.bankAccountId, decision: 'approve' }, admin);

      // Cannot withdraw below minimum (500 THB = 50,000 satang)
      await assert.rejects(
        () => mutate('partner.withdrawal.create', { amount: 10000, idempotencyKey: 'too-low' }, seller),
        /ขั้นต่ำ/,
      );

      // Cannot withdraw more than available
      await assert.rejects(
        () => mutate('partner.withdrawal.create', { amount: 999999900, idempotencyKey: 'too-high' }, seller),
        /เกินกว่ายอด/,
      );

      // Agency2 cannot access seller1 payout data or cancel seller1 withdrawal
      const partner2 = await getPartnerPayoutSummary(seller2);
      assert.equal(partner2.storeId, 'agency2');
      assert.equal(partner2.settlements.length, 0);

      // Concurrent requests: run two simultaneous withdrawals totaling more than available
      const p = await getPartnerPayoutSummary(seller);
      const halfPlus = Math.floor(p.balance.available * 0.75);
      const results = await Promise.allSettled([
        mutate('partner.withdrawal.create', { amount: halfPlus, idempotencyKey: 'conc-1' }, seller),
        mutate('partner.withdrawal.create', { amount: halfPlus, idempotencyKey: 'conc-2' }, seller),
      ]);
      const fulfilled = results.filter(r => r.status === 'fulfilled');
      const rejected = results.filter(r => r.status === 'rejected');
      assert.equal(fulfilled.length, 1, 'only one concurrent withdrawal should succeed');
      assert.equal(rejected.length, 1, 'the second concurrent withdrawal must fail safely');

      const w1 = (fulfilled[0] as PromiseFulfilledResult<any>).value;
      // Agency2 cannot cancel seller1 withdrawal
      await assert.rejects(() => mutate('partner.withdrawal.cancel', { withdrawalId: w1.withdrawalId }, seller2), /ไม่พบ/);

      // Cancel withdrawal returns reserved -> available
      const beforeCancel = await getPartnerPayoutSummary(seller);
      assert.equal(beforeCancel.balance.reserved, halfPlus);
      await mutate('partner.withdrawal.cancel', { withdrawalId: w1.withdrawalId }, seller);
      const afterCancel = await getPartnerPayoutSummary(seller);
      assert.equal(afterCancel.balance.reserved, 0);
      assert.equal(afterCancel.balance.available, beforeCancel.balance.available + halfPlus);

      // Changing verified bank account triggers 24h withdrawal lock
      const changed = await mutate(
        'partner.bank.save',
        { bankCode: 'SCB', accountName: 'บจก. เอเจนซี่ทดสอบ', accountNumber: '9876543210', proofKey: 'payout-docs/bank/test-2' },
        seller,
      );
      await mutate('admin.bank.review', { bankAccountId: changed.bankAccountId, decision: 'approve' }, admin);
      await assert.rejects(
        () => mutate('partner.withdrawal.create', { amount: 50000, idempotencyKey: 'locked-bank' }, seller),
        /ระงับการถอนชั่วคราว/,
      );
      // Clear test lock so we can test full payout lifecycle next
      await query('update agency_bank_accounts set withdrawal_locked_until=null where id=$1', [changed.bankAccountId]);
    });

    await t.test('full withdrawal lifecycle: requested -> approved -> processing -> paid & prevent double pay', async () => {
      const wd = await mutate('partner.withdrawal.create', { amount: 60000, idempotencyKey: 'full-flow-1' }, seller);
      // Cannot pay directly from requested
      await assert.rejects(
        () =>
          mutate(
            'admin.withdrawal.paid',
            { withdrawalId: wd.withdrawalId, bankReference: 'REF-SKIP', transferredAt: new Date().toISOString(), proofKey: 'p1' },
            admin,
          ),
        /processing/,
      );
      await mutate('admin.withdrawal.approve', { withdrawalId: wd.withdrawalId }, admin);
      await mutate('admin.withdrawal.process', { withdrawalId: wd.withdrawalId }, admin);
      await mutate(
        'admin.withdrawal.paid',
        {
          withdrawalId: wd.withdrawalId,
          bankReference: 'KBANK-REF-0001',
          transferredAt: new Date().toISOString(),
          proofKey: 'payout-docs/transfers/slip-1',
        },
        admin,
      );

      // Paid is terminal — cannot cancel, fail, or pay twice
      await assert.rejects(() => mutate('admin.withdrawal.fail', { withdrawalId: wd.withdrawalId, reason: 'retry' }, admin), /processing/);
      await assert.rejects(
        () =>
          mutate(
            'admin.withdrawal.paid',
            { withdrawalId: wd.withdrawalId, bankReference: 'KBANK-REF-0002', transferredAt: new Date().toISOString(), proofKey: 'p2' },
            admin,
          ),
        /ห้ามจ่ายซ้ำ/,
      );
    });

    await t.test('failed transfer reverts balance, reject reverts balance, post-payout refund creates clawback', async () => {
      // Top up available balance
      await buyPayDeliver(true);
      const wdFail = await mutate('partner.withdrawal.create', { amount: 50000, idempotencyKey: 'fail-flow-1' }, seller);
      await mutate('admin.withdrawal.approve', { withdrawalId: wdFail.withdrawalId }, admin);
      await mutate('admin.withdrawal.process', { withdrawalId: wdFail.withdrawalId }, admin);
      const beforeFail = await getPartnerPayoutSummary(seller);
      await mutate('admin.withdrawal.fail', { withdrawalId: wdFail.withdrawalId, reason: 'บัญชีปลายทางปิด' }, admin);
      const afterFail = await getPartnerPayoutSummary(seller);
      assert.equal(afterFail.balance.available, beforeFail.balance.available + 50000);
      assert.equal(afterFail.balance.reserved, beforeFail.balance.reserved - 50000);

      // Post-payout refund when available < refund amount creates clawback & auto-recovers on next release
      const oPost = await buyPayDeliver(true);
      const cur = await getPartnerPayoutSummary(seller);
      // Withdraw almost entire available balance leaving < 50000
      const wdAll = await mutate('partner.withdrawal.create', { amount: cur.balance.available, idempotencyKey: 'drain-all' }, seller);
      await mutate('admin.withdrawal.approve', { withdrawalId: wdAll.withdrawalId }, admin);
      await mutate('admin.withdrawal.process', { withdrawalId: wdAll.withdrawalId }, admin);
      await mutate(
        'admin.withdrawal.paid',
        { withdrawalId: wdAll.withdrawalId, bankReference: 'KBANK-REF-0009', transferredAt: new Date().toISOString(), proofKey: 'slip-9' },
        admin,
      );

      await mutate('admin.settlement.refund', { orderId: oPost, reason: 'ลูกค้าขอคืนหลังโอนเงิน' }, admin);
      const afterClaw = await getPartnerPayoutSummary(seller);
      assert.ok(afterClaw.balance.clawback > 0, 'post-payout refund must record clawback');

      // New order completion automatically offsets clawback!
      const oRecover = await buyPayDeliver(true);
      const oRecoverRow = (await query('select net from orders where id=$1', [oRecover])).rows[0];
      const afterRecover = await getPartnerPayoutSummary(seller);
      assert.equal(afterRecover.balance.clawback, 0);
      assert.equal(afterRecover.balance.available, Number(oRecoverRow.net) - afterClaw.balance.clawback);

      const adminDash = await getAdminPayoutDashboard(admin);
      assert.equal(adminDash.reconciliation.balanced, true);
    });

    await t.test('auto-release releases delivered orders past 7 days only when no open dispute', async () => {
      const oAuto = await buyPayDeliver(false);
      await query("update deliveries set created_at = now() - interval '8 days' where order_id=$1", [oAuto]);
      const oDisputed = await buyPayDeliver(false);
      await query("update deliveries set created_at = now() - interval '8 days' where order_id=$1", [oDisputed]);
      await mutate('case.open', { orderId: oDisputed, reason: 'วอยเชอร์ใช้งานไม่ได้' }, buyer);

      const jobRes = await runPayoutScheduledJobs();
      assert.equal(jobRes.autoReleased, 1);

      const sAuto = (await query('select status, release_mode from order_settlements where order_id=$1', [oAuto])).rows[0];
      const sDisputed = (await query('select status from order_settlements where order_id=$1', [oDisputed])).rows[0];
      assert.equal(sAuto.status, 'available');
      assert.equal(sAuto.release_mode, 'auto_release');
      assert.equal(sDisputed.status, 'on_hold');

      const adminDash = await getAdminPayoutDashboard(admin);
      assert.equal(adminDash.reconciliation.balanced, true);
    });
  } finally {
    await pool.end();
  }
});
