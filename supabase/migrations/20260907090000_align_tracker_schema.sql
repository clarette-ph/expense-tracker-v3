-- Align both production databases with the application data model.
alter table public.parsed_transactions
  add column if not exists debt_reference_id uuid null,
  add column if not exists recurring_id uuid null,
  add column if not exists source_hash text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'parsed_transactions_debt_reference_id_fkey'
  ) then
    alter table public.parsed_transactions
      add constraint parsed_transactions_debt_reference_id_fkey
      foreign key (debt_reference_id) references public.parsed_transactions(id) on delete set null;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'parsed_transactions_recurring_id_fkey'
  ) then
    alter table public.parsed_transactions
      add constraint parsed_transactions_recurring_id_fkey
      foreign key (recurring_id) references public.recurring_payments(id) on delete set null;
  end if;
end $$;

alter table public.recurring_payments
  add column if not exists duration_repeats integer null,
  add column if not exists source_hash text null;

alter table public.ai_cache
  add column if not exists goal_key text null;

update public.parsed_transactions set is_coming = false where is_coming is null;
alter table public.parsed_transactions alter column is_coming set default false;
alter table public.parsed_transactions alter column is_coming set not null;

alter table public.parsed_transactions drop constraint if exists parsed_transactions_amount_check;
alter table public.parsed_transactions drop constraint if exists parsed_transactions_amount_nonzero;
alter table public.parsed_transactions
  add constraint parsed_transactions_amount_nonzero check (amount <> 0);

alter table public.parsed_transactions drop constraint if exists parsed_transactions_type_check;
alter table public.parsed_transactions
  add constraint parsed_transactions_type_check
  check (type = any (array['Expense'::text, 'Income'::text, 'Subscription'::text]));

create index if not exists parsed_transactions_source_hash_created_idx
  on public.parsed_transactions (source_hash, created_at desc);
create index if not exists recurring_payments_source_hash_created_idx
  on public.recurring_payments (source_hash, created_at desc);
create index if not exists parsed_transactions_debt_reference_idx
  on public.parsed_transactions (debt_reference_id);
create index if not exists parsed_transactions_recurring_id_idx
  on public.parsed_transactions (recurring_id);

insert into public.categories (id, name, icon_name, color, is_custom) values
('cat-income-1','Salary','briefcase','#FCE34D',false),
('cat-income-2','Side Hustle','zap','#FCE34D',false),
('cat-income-3','Affiliate','link','#FCE34D',false),
('cat-income-4','Partner Support','heart','#FCE34D',false),
('cat-income-5','Family Support','users','#FCE34D',false),
('cat-income-6','Bonus','dollar-sign','#FCE34D',false),
('cat-exp-1','Transport','car','#FE5934',false),
('cat-exp-2','Food','utensils','#FE5934',false),
('cat-exp-3','Groceries','shopping_bag','#FE5934',false),
('cat-exp-4','Personal Care','heart','#FE5934',false),
('cat-exp-5','Beauty','star','#FE5934',false),
('cat-exp-6','Health','activity','#FE5934',false),
('cat-exp-7','Home','home','#FE5934',false),
('cat-exp-8','Pets','smile','#FE5934',false),
('cat-exp-9','Leisure','film','#FE5934',false),
('cat-exp-10','Gadgets','smartphone','#FE5934',false),
('cat-exp-11','Subscriptions','repeat','#FE5934',false),
('cat-exp-12','Gifts','gift','#FE5934',false),
('cat-exp-13','Savings','piggy_bank','#FE5934',false),
('cat-exp-14','Work','briefcase','#FE5934',false),
('cat-exp-15','Utilities','phone','#FE5934',false),
('cat-exp-16','Hobbies','book','#FE5934',false)
on conflict (id) do update set
  name = excluded.name,
  icon_name = excluded.icon_name,
  color = excluded.color,
  is_custom = excluded.is_custom;

insert into public.contexts (id, name, icon_name, color, is_custom) values
('ctx-1','Personal','user','#D3DFD4',false),
('ctx-2','Partner','heart','#D3DFD4',false),
('ctx-3','Friends','users','#D3DFD4',false),
('ctx-4','Family','home','#D3DFD4',false),
('ctx-5','Hustle','briefcase','#D3DFD4',false),
('ctx-6','Work','users','#D3DFD4',false)
on conflict (id) do update set
  name = excluded.name,
  icon_name = excluded.icon_name,
  color = excluded.color,
  is_custom = excluded.is_custom;
