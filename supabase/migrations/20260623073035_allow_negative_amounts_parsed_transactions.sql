
ALTER TABLE parsed_transactions
  DROP CONSTRAINT IF EXISTS parsed_transactions_amount_check;

ALTER TABLE parsed_transactions
  ADD CONSTRAINT parsed_transactions_amount_nonzero CHECK (amount <> 0);
