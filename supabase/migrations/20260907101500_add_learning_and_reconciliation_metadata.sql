alter table public.parsed_transactions
  add column if not exists category_manually_set boolean not null default false,
  add column if not exists context_manually_set boolean not null default false,
  add column if not exists reconciliation_target_balance numeric null;
