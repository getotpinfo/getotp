-- Bind manual crypto deposit claims to the originating wallet address.
-- Existing submissions remain unbound and therefore cannot be auto-credited by the hardened webhook.
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS source_address text;
CREATE INDEX IF NOT EXISTS deposit_crypto_source_address_idx
  ON deposit_submissions (lower(source_address))
  WHERE method_id='manual_crypto' AND source_address IS NOT NULL;
