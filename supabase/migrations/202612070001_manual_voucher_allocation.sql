-- Existing orders keep their original item assignments. New digital document orders
-- reserve a quantity and receive exact items only when an admin dispatches them.
alter table public.orders add column if not exists allocation_mode text not null default 'legacy';
alter table public.orders add constraint orders_allocation_mode_check check (allocation_mode in ('legacy','manual'));
create index if not exists orders_manual_stock on public.orders(offer_id,status) where allocation_mode='manual';
