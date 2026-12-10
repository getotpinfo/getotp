-- Paystack hosted checkout metadata. This does not enable the method by itself.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_reference text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_checkout_url text;
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_reference_unique
  ON payments(provider, provider_reference) WHERE provider_reference IS NOT NULL;
