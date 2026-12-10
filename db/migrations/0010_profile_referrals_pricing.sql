-- Profile preferences, referral attribution, data-driven pricing plans and payment fee labels.
ALTER TABLE users ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'English';
ALTER TABLE users ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'USD';
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_unique ON users(referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_referred_by_idx ON users(referred_by) WHERE referred_by IS NOT NULL;

ALTER TABLE payment_method_settings ADD COLUMN IF NOT EXISTS fee_label text NOT NULL DEFAULT '';
UPDATE payment_method_settings SET fee_label = CASE method_id
  WHEN 'paystack' THEN '2.9% + $0.30' WHEN 'paypal' THEN '3.5% + $0.30' WHEN 'bank_transfer' THEN '0.0%'
  WHEN 'stripe' THEN '2.9% + $0.30' WHEN 'coinbase_commerce' THEN '1.0%' WHEN 'nowpayments' THEN '1.5%'
  WHEN 'manual_crypto' THEN '0.0%' ELSE '' END
WHERE fee_label = '';

CREATE TABLE IF NOT EXISTS pricing_plans (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9_-]{2,32}$'),
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  price_minor integer NOT NULL CHECK (price_minor >= 0),
  features text[] NOT NULL DEFAULT '{}',
  featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO pricing_plans (id, name, tagline, price_minor, features, featured, sort_order) VALUES
  ('basic', 'Basic', 'Perfect for occasional use', 20, ARRAY['Standard delivery','200+ countries','Email support'], false, 1),
  ('pro', 'Pro', 'For regular users', 16, ARRAY['Faster delivery','200+ countries','Priority support'], true, 2),
  ('business', 'Business', 'For high volume', 12, ARRAY['Lowest rates','Global coverage','Dedicated support'], false, 3)
ON CONFLICT (id) DO NOTHING;
