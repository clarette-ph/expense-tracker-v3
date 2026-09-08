create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

grant select, insert, update on table public.app_settings to anon, authenticated;
