-- Manual Payout System: non-destructive schema for Agency balances, double-entry ledger,
-- settlements, bank accounts, withdrawals, commissions, payout settings, and financial audit logs.
-- Accessed server-side only; RLS enabled and all privileges revoked from public/anon/authenticated.

create table if not exists public.payout_settings (
  id integer primary key check (id = 1),
  min_withdrawal integer not null default 50000 check (min_withdrawal >= 0),
  withdrawal_fee integer not null default 0 check (withdrawal_fee >= 0),
  processing_time_text text not null default '1 วันทำการ',
  auto_release_days integer not null default 7 check (auto_release_days between 1 and 90),
  bank_change_lock_hours integer not null default 24 check (bank_change_lock_hours between 0 and 720),
  payout_mode text not null default 'manual' check (payout_mode in ('manual', 'automatic')),
  withdrawals_enabled boolean not null default true,
  live_payout_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text references public.users(id)
);
insert into public.payout_settings(id) values (1) on conflict do nothing;

create table if not exists public.commission_settings (
  store_id text primary key references public.stores(id) on delete cascade,
  commission_type text not null default 'percentage_of_profit'
    check (commission_type in ('percentage_of_profit', 'percentage_of_sale', 'fixed_per_voucher')),
  rate_bps integer not null default 1000 check (rate_bps between 0 and 5000),
  fixed_fee_satang integer not null default 0 check (fixed_fee_satang >= 0),
  withdrawals_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by text references public.users(id)
);

create table if not exists public.agency_balances (
  store_id text primary key references public.stores(id) on delete cascade,
  pending_balance bigint not null default 0 check (pending_balance >= 0),
  available_balance bigint not null default 0 check (available_balance >= 0),
  reserved_balance bigint not null default 0 check (reserved_balance >= 0),
  on_hold_balance bigint not null default 0 check (on_hold_balance >= 0),
  clawback_balance bigint not null default 0 check (clawback_balance >= 0),
  total_sales bigint not null default 0 check (total_sales >= 0),
  total_commission bigint not null default 0 check (total_commission >= 0),
  total_net_earned bigint not null default 0 check (total_net_earned >= 0),
  total_withdrawn bigint not null default 0 check (total_withdrawn >= 0),
  currency text not null default 'THB' check (currency = 'THB'),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_settlements (
  order_id text primary key references public.orders(id),
  store_id text not null references public.stores(id),
  status text not null check (status in ('pending', 'available', 'on_hold', 'refunded')),
  sale_price integer not null check (sale_price > 0),
  subtotal integer not null check (subtotal > 0),
  shipping_fee integer not null check (shipping_fee >= 0),
  voucher_cost integer not null check (voucher_cost >= 0),
  quantity integer not null check (quantity > 0),
  commission_type text not null default 'percentage_of_profit'
    check (commission_type in ('percentage_of_profit', 'percentage_of_sale', 'fixed_per_voucher')),
  commission_rate integer not null check (commission_rate >= 0),
  commission_amount integer not null check (commission_amount >= 0),
  applicable_fees integer not null default 0 check (applicable_fees >= 0),
  agency_net_amount integer not null check (agency_net_amount >= 0),
  refunded_amount integer not null default 0 check (refunded_amount >= 0),
  hold_reason text not null default '',
  released_at timestamptz,
  released_by text references public.users(id),
  release_mode text check (release_mode in ('buyer_confirm', 'auto_release', 'admin_release')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists order_settlements_store_status
  on public.order_settlements(store_id, status, created_at desc);

create table if not exists public.agency_bank_accounts (
  id text primary key,
  store_id text not null references public.stores(id) on delete cascade,
  bank_code text not null,
  bank_name text not null,
  account_name text not null,
  account_number_encrypted text not null,
  account_number_last4 text not null,
  account_number_masked text not null,
  proof_key text not null default '',
  proof_driver text not null default 'r2' check (proof_driver in ('r2', 'supabase')),
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'verified', 'rejected')),
  is_primary boolean not null default true,
  verified_at timestamptz,
  verified_by text references public.users(id),
  rejection_reason text not null default '',
  withdrawal_locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists agency_bank_primary_unique
  on public.agency_bank_accounts(store_id) where is_primary = true;
create index if not exists agency_bank_store_idx
  on public.agency_bank_accounts(store_id, created_at desc);

create table if not exists public.withdrawal_requests (
  id text primary key,
  reference_no text not null unique,
  store_id text not null references public.stores(id),
  bank_account_id text not null references public.agency_bank_accounts(id),
  bank_snapshot jsonb not null,
  amount bigint not null check (amount > 0),
  fee bigint not null default 0 check (fee >= 0),
  net_amount bigint not null check (net_amount > 0 and net_amount = amount - fee),
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'processing', 'paid', 'rejected', 'failed', 'cancelled')),
  payout_mode text not null default 'manual' check (payout_mode in ('manual', 'automatic')),
  is_live boolean not null default false,
  provider_name text not null default 'manual',
  idempotency_key text not null unique,
  hold_for_dispute boolean not null default false,
  hold_reason text not null default '',
  admin_note text not null default '',
  rejection_reason text not null default '',
  requested_by text not null references public.users(id),
  approved_by text references public.users(id),
  approved_at timestamptz,
  processing_at timestamptz,
  paid_by text references public.users(id),
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists withdrawal_requests_store_idx
  on public.withdrawal_requests(store_id, status, created_at desc);

create table if not exists public.payout_transactions (
  id text primary key,
  withdrawal_id text not null unique references public.withdrawal_requests(id),
  store_id text not null references public.stores(id),
  provider_name text not null default 'manual',
  bank_reference text not null unique,
  amount bigint not null check (amount > 0),
  transferred_at timestamptz not null,
  proof_key text not null,
  proof_driver text not null default 'r2' check (proof_driver in ('r2', 'supabase')),
  note text not null default '',
  recorded_by text not null references public.users(id),
  created_at timestamptz not null default now()
);
create index if not exists payout_transactions_store_idx
  on public.payout_transactions(store_id, created_at desc);

create table if not exists public.financial_ledger (
  transaction_id text primary key,
  agency_id text not null references public.stores(id),
  order_id text references public.orders(id),
  withdrawal_id text references public.withdrawal_requests(id),
  transaction_type text not null check (transaction_type in (
    'order_paid_pending',
    'settlement_released',
    'settlement_held',
    'settlement_unheld',
    'withdrawal_reserved',
    'withdrawal_cancelled',
    'withdrawal_rejected',
    'withdrawal_failed_reverted',
    'withdrawal_paid',
    'refund_pending_reversed',
    'refund_available_reversed',
    'refund_clawback_created',
    'clawback_recovered',
    'manual_adjustment'
  )),
  amount bigint not null check (amount > 0),
  currency text not null default 'THB' check (currency = 'THB'),
  source_balance text not null,
  destination_balance text not null,
  reference_id text not null,
  idempotency_key text not null unique,
  note text not null default '',
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  created_by text not null references public.users(id)
);
create index if not exists financial_ledger_agency_idx
  on public.financial_ledger(agency_id, created_at desc);
create index if not exists financial_ledger_order_idx
  on public.financial_ledger(order_id) where order_id is not null;
create index if not exists financial_ledger_withdrawal_idx
  on public.financial_ledger(withdrawal_id) where withdrawal_id is not null;

create table if not exists public.financial_audit_logs (
  id text primary key,
  actor_id text not null references public.users(id),
  actor_role text not null,
  agency_id text references public.stores(id),
  entity_type text not null,
  entity_id text not null,
  action text not null,
  before_state jsonb,
  after_state jsonb,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists financial_audit_agency_idx
  on public.financial_audit_logs(agency_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array[
    'payout_settings',
    'commission_settings',
    'agency_balances',
    'order_settlements',
    'agency_bank_accounts',
    'withdrawal_requests',
    'payout_transactions',
    'financial_ledger',
    'financial_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on public.%I from authenticated', t);
    end if;
  end loop;
end $$;
