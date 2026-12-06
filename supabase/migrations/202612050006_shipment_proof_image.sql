alter table public.deliveries add column if not exists proof_image_key text;
alter table public.deliveries add column if not exists proof_image_driver text check(proof_image_driver in ('r2','supabase'));
