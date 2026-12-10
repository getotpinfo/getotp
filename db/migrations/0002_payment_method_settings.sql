-- Durable payment-method controls. Admin APIs must enforce server-verified admin RBAC.
CREATE TABLE IF NOT EXISTS payment_method_settings (
  method_id text PRIMARY KEY CHECK (method_id IN (
    'paystack', 'paypal', 'bank_transfer', 'stripe',
    'coinbase_commerce', 'nowpayments', 'manual_crypto'
  )),
  enabled boolean NOT NULL DEFAULT false,
  display_name text NOT NULL,
  requires_webhook boolean NOT NULL DEFAULT true,
  requires_manual_review boolean NOT NULL DEFAULT false,
  configuration_status text NOT NULL DEFAULT 'not_configured'
    CHECK (configuration_status IN ('not_configured', 'sandbox', 'ready', 'disabled')),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO payment_method_settings
  (method_id, enabled, display_name, requires_webhook, requires_manual_review, configuration_status)
VALUES
  ('paystack', false, 'Paystack', true, false, 'not_configured'),
  ('paypal', false, 'PayPal', true, false, 'not_configured'),
  ('bank_transfer', false, 'Direct bank transfer', false, true, 'not_configured'),
  ('stripe', false, 'Stripe', true, false, 'not_configured'),
  ('coinbase_commerce', false, 'Coinbase Commerce', true, false, 'not_configured'),
  ('nowpayments', false, 'NOWPayments', true, false, 'not_configured'),
  ('manual_crypto', false, 'Manual crypto deposit', false, true, 'not_configured')
ON CONFLICT (method_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS deposit_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  method_id text NOT NULL REFERENCES payment_method_settings(method_id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'awaiting_review', 'confirmed', 'rejected', 'expired', 'refunded')),
  provider_reference text,
  transaction_hash text,
  customer_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deposit_submissions_user_created_idx ON deposit_submissions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS deposit_submissions_review_idx ON deposit_submissions(status, created_at ASC);
