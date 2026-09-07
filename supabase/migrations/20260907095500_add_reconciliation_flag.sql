alter table public.parsed_transactions
  add column if not exists is_reconciliation boolean not null default false;
