-- One order may reserve equivalent stock from several existing offer batches.
create table if not exists public.order_lots (
  order_id text not null references public.orders(id),
  offer_id text not null references public.offers(id),
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price > 0),
  unit_cost integer not null check (unit_cost >= 0),
  fee integer not null check (fee >= 0),
  terms jsonb not null,
  primary key (order_id, offer_id)
);
create index if not exists order_lots_offer on public.order_lots(offer_id);
alter table public.order_lots enable row level security;
revoke all on public.order_lots from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on public.order_lots from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on public.order_lots from authenticated; end if;
end $$;
