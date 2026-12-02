-- Server-only application schema. Supabase API roles have no application-table access.
create table if not exists public.users (
 id text primary key, email text not null unique, password_hash text not null,
 name text not null, role text not null default 'buyer' check(role in ('buyer','seller','admin')),
 phone text not null default '', address text not null default '', avatar text not null default '', created_at timestamptz not null default now()
);
create table if not exists public.sessions (
 token_hash text primary key, user_id text not null references public.users(id) on delete cascade,
 csrf text not null, expires_at timestamptz not null, created_at timestamptz not null default now()
);
create table if not exists public.line_identities (
 provider text not null, subject text not null, user_id text not null references public.users(id) on delete cascade,
 primary key(provider,subject), unique(provider,user_id)
);
create table if not exists public.line_proofs (
 id text primary key, session_hash text, provider text not null, subject text not null,
 expires_at timestamptz not null, used_by text references public.users(id)
);
create table if not exists public.auth_attempts (key text primary key,attempts integer not null default 0,reset_at timestamptz not null);
create table if not exists public.stores (
 id text primary key, owner_id text not null unique references public.users(id), name text not null,
 type text not null check(type in ('blogger','agency')), status text not null check(status in ('pending','approved','changes','paused')),
 bio text not null default '', review_url text not null default '', review_owner text not null default '',
 coordinator text not null default '', source text not null default '', reason text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.hotels (id text primary key,data jsonb not null);
create table if not exists public.offers (
 id text primary key, hotel_id text not null references public.hotels(id), store_id text not null references public.stores(id),
 status text not null check(status in ('pending','approved','changes','paused')), room text not null,
 price integer not null check(price>0), quantity integer not null check(quantity>0),
 type text not null check(type in ('digital','paper')), expires date not null,
 data jsonb not null default '{}', reason text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.settings (id integer primary key check(id=1),fee_bps integer not null check(fee_bps between 0 and 5000));
insert into public.settings(id,fee_bps) values(1,1000) on conflict do nothing;
create table if not exists public.orders (
 id text primary key,offer_id text not null references public.offers(id),buyer_id text not null references public.users(id),
 store_id text not null references public.stores(id),status text not null check(status in ('reserved','paid','sent','received','cancelled','expired','disputed','refunded')),
 quantity integer not null check(quantity>0),unit_price integer not null check(unit_price>0),subtotal integer not null check(subtotal>0),
 shipping_fee integer not null check(shipping_fee>=0),total integer not null check(total=subtotal+shipping_fee),
 fee_bps integer not null check(fee_bps between 0 and 5000),fee integer not null check(fee>=0),net integer not null check(net=total-fee),
 snapshot jsonb not null,address text not null default '',expires_at timestamptz not null,
 created_at timestamptz not null default now(),paid_at timestamptz,received_at timestamptz
);
create index if not exists orders_buyer on public.orders(buyer_id,created_at desc);
create index if not exists orders_store on public.orders(store_id,created_at desc);
create index if not exists orders_expiry on public.orders(expires_at) where status='reserved';
create table if not exists public.voucher_units (
 id text primary key,offer_id text not null references public.offers(id),
 status text not null default 'available' check(status in ('available','reserved','sold','quarantined')),
 order_id text references public.orders(id),secret text,secret_hash text unique,
 check((status='available' and order_id is null) or (status<>'available' and order_id is not null))
);
create index if not exists units_stock on public.voucher_units(offer_id,status);
create index if not exists units_order on public.voucher_units(order_id);
create table if not exists public.voucher_codes (
 code_hash text primary key,unit_id text not null references public.voucher_units(id),order_id text not null references public.orders(id),
 code text not null,created_at timestamptz not null default now()
);
create table if not exists public.payments (
 id text primary key,order_id text not null unique references public.orders(id),amount integer not null check(amount>0),
 status text not null check(status in ('paid','refunded')), created_at timestamptz not null default now()
);
create table if not exists public.deliveries (
 id text primary key,order_id text not null references public.orders(id),tracking text not null default '',carrier text not null default '',
 created_at timestamptz not null default now()
);
create table if not exists public.ledger (
 id text primary key,order_id text not null references public.orders(id),store_id text not null references public.stores(id),
 kind text not null check(kind in ('hold','fee','payout','refund')),amount integer not null check(amount>=0),
 created_at timestamptz not null default now(),unique(order_id,kind)
);
create table if not exists public.cases (
 id text primary key,order_id text not null references public.orders(id),buyer_id text not null references public.users(id),
 reason text not null,status text not null default 'open' check(status in ('open','resolved')),
 resolution text check(resolution in ('refund','resend')),admin_reason text not null default '',resolved_by text references public.users(id),
 created_at timestamptz not null default now(),resolved_at timestamptz
);
create unique index if not exists one_open_case on public.cases(order_id) where status='open';
create table if not exists public.notifications (
 id text primary key,user_id text not null references public.users(id),order_id text references public.orders(id),
 kind text not null,message text not null,created_at timestamptz not null default now(), unique(user_id,order_id,kind)
);
create table if not exists public.favorites (user_id text references public.users(id) on delete cascade,hotel_id text references public.hotels(id),primary key(user_id,hotel_id));
create table if not exists public.direct_rates (
 id text primary key,hotel_id text not null references public.hotels(id),room text not null,price integer not null check(price>0),
 stay_date date not null,valid_until date not null,source text not null,data jsonb not null,
 checked_at timestamptz not null default now(),created_by text not null references public.users(id)
);
create table if not exists public.audit_logs (
 id text primary key,actor_id text not null references public.users(id),action text not null,target_id text not null,
 reason text not null default '',data jsonb not null default '{}',created_at timestamptz not null default now()
);
do $$ declare t text; begin
 foreach t in array array['users','sessions','line_identities','line_proofs','auth_attempts','stores','hotels','offers','settings','orders','voucher_units','voucher_codes','payments','deliveries','ledger','cases','notifications','favorites','direct_rates','audit_logs'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public',t);
   if exists(select 1 from pg_roles where rolname='anon') then execute format('revoke all on public.%I from anon',t); end if;
   if exists(select 1 from pg_roles where rolname='authenticated') then execute format('revoke all on public.%I from authenticated',t); end if;
 end loop;
end $$;
