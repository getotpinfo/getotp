-- Auditable identifiers from independently verified bank and blockchain events.
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS verified_transaction_id text;
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS verification_source text;
CREATE INDEX IF NOT EXISTS deposit_bank_reference_lookup_idx
  ON deposit_submissions (lower(provider_reference)) WHERE method_id='bank_transfer' AND provider_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS deposit_crypto_hash_lookup_idx
  ON deposit_submissions (lower(transaction_hash)) WHERE method_id='manual_crypto' AND transaction_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS deposit_verified_transaction_unique
  ON deposit_submissions (method_id, lower(verified_transaction_id)) WHERE verified_transaction_id IS NOT NULL;
