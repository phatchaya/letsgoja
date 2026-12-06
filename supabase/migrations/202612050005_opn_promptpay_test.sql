-- Test-mode PromptPay is explicitly separate from simulated orders. No live charges.
alter table public.orders add column if not exists payment_method text not null default 'simulated'
  check (payment_method in ('simulated','opn_test'));

create table if not exists public.opn_test_charges (
  order_id text primary key references public.orders(id),
  charge_id text not null unique,
  amount integer not null check (amount > 0),
  qr_url text not null,
  status text not null default 'pending' check (status in ('pending','successful','failed','expired','late')),
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
alter table public.opn_test_charges enable row level security;
revoke all on public.opn_test_charges from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname='anon') then revoke all on public.opn_test_charges from anon; end if;
  if exists(select 1 from pg_roles where rolname='authenticated') then revoke all on public.opn_test_charges from authenticated; end if;
end $$;
