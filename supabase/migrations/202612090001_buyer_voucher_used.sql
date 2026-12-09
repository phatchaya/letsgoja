-- Allow buyers to self-mark individual delivered voucher units as used with an optional personal note.
-- Transaction/escrow statuses (orders.status, voucher_units.status) remain unchanged.
alter table public.voucher_units
  add column if not exists buyer_used_at timestamptz,
  add column if not exists buyer_used_note text not null default '';
