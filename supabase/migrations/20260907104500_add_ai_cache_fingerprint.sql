alter table public.ai_cache
  add column if not exists tx_fingerprint text null;
