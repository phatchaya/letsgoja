alter table public.voucher_units add column if not exists private_serial text;
alter table public.voucher_units add column if not exists private_serial_hash text;
create unique index if not exists voucher_units_private_serial_hash on public.voucher_units(private_serial_hash)
  where private_serial_hash is not null and status<>'void';
