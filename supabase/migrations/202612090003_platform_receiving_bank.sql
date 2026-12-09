alter table public.settings
  add column if not exists receiving_bank jsonb not null default
  '{"bankCode":"KBANK","bankName":"ธนาคารกสิกรไทย","accountName":"LetsGoJa","accountNumber":"025-3-33742-7","note":""}'::jsonb;
