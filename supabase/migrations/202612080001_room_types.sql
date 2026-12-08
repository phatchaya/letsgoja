-- Offers remain the voucher batches; each offer may point to a hotel room type.
create table if not exists public.room_types (
  id text primary key,
  hotel_id text not null references public.hotels(id),
  name text not null check (btrim(name) <> ''),
  normalized_name text not null check (btrim(normalized_name) <> ''),
  description text not null default '',
  photo_keys jsonb not null default '[]'::jsonb check (jsonb_typeof(photo_keys) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hotel_id, normalized_name),
  unique (hotel_id, id)
);

alter table public.offers add column if not exists room_type_id text;
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.offers'::regclass and conname = 'offers_room_type_hotel_fk'
  ) then
    alter table public.offers add constraint offers_room_type_hotel_fk
      foreign key (hotel_id, room_type_id) references public.room_types(hotel_id, id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.offers'::regclass and conname = 'offers_room_type_hotel_check'
  ) then
    alter table public.offers add constraint offers_room_type_hotel_check
      check (room_type_id is null or hotel_id is not null);
  end if;
end $$;
create index if not exists offers_room_type on public.offers(room_type_id) where room_type_id is not null;

-- Keep all existing offer room labels and link nonblank ones to a shared master row.
with normalized_offers as (
  select hotel_id,
    btrim(regexp_replace(room, '[[:space:]]+', ' ', 'g')) as name,
    lower(btrim(regexp_replace(room, '[[:space:]]+', ' ', 'g'))) as normalized_name
  from public.offers
  where hotel_id is not null
), distinct_rooms as (
  select hotel_id, min(name) as name, normalized_name
  from normalized_offers
  where normalized_name <> ''
  group by hotel_id, normalized_name
)
insert into public.room_types(id, hotel_id, name, normalized_name)
select 'roomtype-' || gen_random_uuid()::text, hotel_id, name, normalized_name
from distinct_rooms
on conflict (hotel_id, normalized_name) do nothing;

update public.offers o
set room_type_id = r.id
from public.room_types r
where o.room_type_id is null and o.hotel_id = r.hotel_id
  and lower(btrim(regexp_replace(o.room, '[[:space:]]+', ' ', 'g'))) = r.normalized_name;

-- Link future inserts, including legacy seed/import paths, to the same room master.
create or replace function public.link_offer_room_type() returns trigger
language plpgsql as $$
declare normalized text;
begin
  normalized := lower(btrim(regexp_replace(new.room, '[[:space:]]+', ' ', 'g')));
  if new.hotel_id is null or normalized = '' then
    new.room_type_id := null;
    return new;
  end if;
  insert into public.room_types(id, hotel_id, name, normalized_name)
  values ('roomtype-' || gen_random_uuid()::text, new.hotel_id,
    btrim(regexp_replace(new.room, '[[:space:]]+', ' ', 'g')), normalized)
  on conflict (hotel_id, normalized_name) do nothing;
  select id into new.room_type_id from public.room_types
    where hotel_id = new.hotel_id and normalized_name = normalized;
  return new;
end $$;
drop trigger if exists offers_link_room_type on public.offers;
create trigger offers_link_room_type before insert or update of hotel_id, room
on public.offers for each row execute function public.link_offer_room_type();

alter table public.room_types enable row level security;
revoke all on public.room_types from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.room_types from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.room_types from authenticated;
  end if;
end $$;
