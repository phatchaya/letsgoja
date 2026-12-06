alter table public.deliveries add column shipping_status text
  check(shipping_status in ('shipped','delivered','delivery_failed','returned'));
alter table public.deliveries add column shipping_proof text not null default '';
alter table public.deliveries add column shipping_updated_at timestamptz;
