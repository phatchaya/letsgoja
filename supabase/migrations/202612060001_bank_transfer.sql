alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check check (payment_method in ('simulated','opn_test','bank_transfer'));
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('reserved','payment_review','paid','sent','received','cancelled','expired','disputed','refunded'));

create table if not exists public.bank_transfer_proofs (
  order_id text primary key references public.orders(id),
  slip_key text not null unique,
  slip_driver text not null check (slip_driver in ('r2','supabase')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text references public.users(id),
  review_reason text
);
alter table public.bank_transfer_proofs enable row level security;
revoke all on public.bank_transfer_proofs from public;
do $$ begin
  if exists(select 1 from pg_roles where rolname='anon') then revoke all on public.bank_transfer_proofs from anon; end if;
  if exists(select 1 from pg_roles where rolname='authenticated') then revoke all on public.bank_transfer_proofs from authenticated; end if;
end $$;
