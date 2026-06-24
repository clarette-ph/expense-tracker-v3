
CREATE TABLE IF NOT EXISTS parsed_transactions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  amount      numeric     NOT NULL CHECK (amount > 0),
  type        text        NOT NULL CHECK (type IN ('Expense', 'Income')),
  category    text        NOT NULL,
  context     text        NOT NULL,
  description text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE parsed_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_select_parsed_transactions" ON parsed_transactions
  FOR SELECT TO anon USING (true);

CREATE POLICY "anon_insert_parsed_transactions" ON parsed_transactions
  FOR INSERT TO anon WITH CHECK (true);
