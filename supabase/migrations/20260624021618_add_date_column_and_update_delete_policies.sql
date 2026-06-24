-- Add date column to parsed_transactions
ALTER TABLE parsed_transactions ADD COLUMN IF NOT EXISTS date text;

-- Backfill date from created_at for existing rows
UPDATE parsed_transactions SET date = created_at::date::text WHERE date IS NULL;

-- Allow anon to update and delete rows
CREATE POLICY "anon_update_parsed_transactions" ON parsed_transactions FOR UPDATE
  TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon_delete_parsed_transactions" ON parsed_transactions FOR DELETE
  TO anon USING (true);
