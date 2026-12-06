alter table public.stores drop constraint stores_type_check;
alter table public.stores add constraint stores_type_check check(type in ('blogger','hotel','agency'));

alter table public.offers drop constraint offers_status_check;
alter table public.offers add constraint offers_status_check
  check(status in ('draft','pending','approved','ready','changes','paused','suspended','rejected','archived'));
alter table public.offers alter column hotel_id drop not null;
alter table public.offers add constraint offers_listing_hotel_check check(hotel_id is not null or status in ('draft','archived'));
alter table public.offers add column draft_data jsonb;
alter table public.offers add column private_cost integer check(private_cost >= 0);
alter table public.offers add column reviewed_by text references public.users(id);
alter table public.offers add column reviewed_at timestamptz;
create index offers_store_created on public.offers(store_id,created_at desc,id);

alter table public.voucher_units drop constraint voucher_units_status_check;
alter table public.voucher_units drop constraint voucher_units_check;
alter table public.voucher_units add constraint voucher_units_status_check
  check(status in ('pending','available','reserved','sold','delivered','quarantined','expired','blocked','void'));
alter table public.voucher_units add constraint voucher_units_order_check
  check((status in ('pending','available','expired','blocked','void') and order_id is null)
    or (status in ('reserved','sold','delivered','quarantined') and order_id is not null));
alter table public.voucher_units add column document_key text unique;
alter table public.voucher_units add column document_fingerprint text;
alter table public.voucher_units add column storage_driver text check(storage_driver in ('r2','supabase'));
alter table public.voucher_units add column reviewed_by text references public.users(id);
alter table public.voucher_units add column reviewed_at timestamptz;
create unique index units_document_fingerprint on public.voucher_units(document_fingerprint) where document_fingerprint is not null;

alter table public.settings add column allow_seller_price_updates boolean not null default false;

alter table public.notifications add column dedupe_key text;
create unique index notifications_dedupe on public.notifications(user_id,dedupe_key) where dedupe_key is not null;
