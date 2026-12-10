-- getotp: full database setup for the Neon SQL Editor. Paste everything and click Run ONCE.
-- It applies migrations 0001-0012 in order and records them so `npm run db:migrate` later skips them.
CREATE TABLE IF NOT EXISTS getotp_schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());

-- ===== 0001_initial.sql =====
-- Production schema foundation. Apply with a migration runner after configuring DATABASE_URL.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TYPE user_role AS ENUM ('customer','support','finance','admin');
CREATE TYPE account_status AS ENUM ('active','suspended','pending_verification');
CREATE TYPE order_status AS ENUM ('pending','allocating','active','sms_received','completed','cancellation_requested','cancelled','expired','failed','refunded');
CREATE TYPE payment_status AS ENUM ('pending','paid','failed','cancelled','refunded','disputed');
CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL UNIQUE, password_hash text, email_verified_at timestamptz, role user_role NOT NULL DEFAULT 'customer', status account_status NOT NULL DEFAULT 'pending_verification', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE wallets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL UNIQUE REFERENCES users(id), currency char(3) NOT NULL DEFAULT 'EUR', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE wallet_transactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet_id uuid NOT NULL REFERENCES wallets(id), type text NOT NULL CHECK (type IN ('deposit','purchase','refund','adjustment','referral')), amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency char(3) NOT NULL, status text NOT NULL CHECK (status IN ('pending','posted','failed','reversed')), reference_type text, reference_id text, idempotency_key text NOT NULL UNIQUE, description text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE ledger_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet_id uuid NOT NULL REFERENCES wallets(id), transaction_id uuid NOT NULL REFERENCES wallet_transactions(id), entry_type text NOT NULL CHECK (entry_type IN ('debit','credit')), amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency char(3) NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ledger_wallet_time_idx ON ledger_entries(wallet_id, created_at DESC);
CREATE TABLE providers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), internal_key text NOT NULL UNIQUE, status text NOT NULL DEFAULT 'enabled', configuration_reference text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), provider_id uuid REFERENCES providers(id), provider_order_id text, country_code char(2) NOT NULL, service_code text NOT NULL, service_name text NOT NULL, phone_number_ciphertext text, status order_status NOT NULL DEFAULT 'pending', price_minor bigint NOT NULL CHECK (price_minor >= 0), provider_cost_minor bigint, currency char(3) NOT NULL, expires_at timestamptz, idempotency_key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,idempotency_key));
CREATE INDEX orders_user_created_idx ON orders(user_id,created_at DESC);
CREATE INDEX orders_status_expiry_idx ON orders(status,expires_at);
CREATE UNIQUE INDEX orders_provider_ref_unique ON orders(provider_id,provider_order_id) WHERE provider_order_id IS NOT NULL;
CREATE TABLE sms_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE, provider_message_id text, sender text, message_body_ciphertext text NOT NULL, received_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX sms_provider_message_unique ON sms_messages(order_id,provider_message_id) WHERE provider_message_id IS NOT NULL;
CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), provider text NOT NULL, provider_payment_id text, amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency char(3) NOT NULL, status payment_status NOT NULL DEFAULT 'pending', idempotency_key text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider,provider_payment_id));
CREATE TABLE webhook_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL, external_event_id text NOT NULL, event_type text NOT NULL, processing_status text NOT NULL DEFAULT 'received', received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, UNIQUE(provider,external_event_id));
CREATE TABLE api_keys (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, label text NOT NULL, key_hash text NOT NULL UNIQUE, scopes text[] NOT NULL DEFAULT '{}', last_used_at timestamptz, expires_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id uuid REFERENCES users(id), action text NOT NULL, target_type text, target_id text, reason text, request_id text, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);

-- ===== 0002_payment_method_settings.sql =====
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

-- ===== 0003_auth_sessions.sql =====
-- Account authentication: raw verification/session tokens are never stored.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx ON auth_sessions(expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_verification_user_idx ON email_verification_tokens(user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key char(64) PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  blocked_until timestamptz
);
CREATE INDEX IF NOT EXISTS auth_rate_limits_cleanup_idx ON auth_rate_limits(window_started_at);

-- ===== 0004_durable_wallet_orders.sql =====
-- Durable wallet and order invariants. Balances are derived from immutable ledger entries.
ALTER TABLE wallets ALTER COLUMN currency SET DEFAULT 'USD';
UPDATE wallets SET currency='USD' WHERE currency <> 'USD' AND NOT EXISTS (
  SELECT 1 FROM wallet_transactions wt WHERE wt.wallet_id=wallets.id AND wt.status='posted'
);

INSERT INTO providers (internal_key, status)
VALUES ('smspool','enabled'), ('juicysms','enabled'), ('demo','disabled')
ON CONFLICT (internal_key) DO NOTHING;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_price_minor bigint;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS provider_cost_currency char(3);
UPDATE orders SET customer_price_minor=price_minor WHERE customer_price_minor IS NULL;
UPDATE orders SET idempotency_key='legacy-' || id::text WHERE idempotency_key IS NULL;
ALTER TABLE orders ALTER COLUMN idempotency_key SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS orders_user_idempotency_unique ON orders(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS orders_user_status_idx ON orders(user_id, status, created_at DESC);

-- Every wallet transaction is uniquely idempotent. A posted transaction must have at least one ledger entry.
CREATE UNIQUE INDEX IF NOT EXISTS ledger_transaction_entry_unique ON ledger_entries(transaction_id, entry_type);
CREATE INDEX IF NOT EXISTS wallet_transactions_wallet_time_idx ON wallet_transactions(wallet_id, created_at DESC);

-- Provider operations with an uncertain outcome stay allocating for reconciliation; never automatically duplicate them.
CREATE TABLE IF NOT EXISTS provider_reconciliation_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE provider_reconciliation_tasks ADD COLUMN IF NOT EXISTS provider_key text;
ALTER TABLE provider_reconciliation_tasks ADD COLUMN IF NOT EXISTS provider_order_id text;
ALTER TABLE provider_reconciliation_tasks ADD COLUMN IF NOT EXISTS phone_number_ciphertext text;

-- ===== 0005_paystack_checkout.sql =====
-- Paystack hosted checkout metadata. This does not enable the method by itself.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_reference text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_checkout_url text;
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_reference_unique
  ON payments(provider, provider_reference) WHERE provider_reference IS NOT NULL;

-- ===== 0006_manual_deposit_review.sql =====
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS deposit_submissions_user_idempotency_unique
  ON deposit_submissions(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS deposit_submissions_method_status_idx
  ON deposit_submissions(method_id, status, created_at DESC);

-- ===== 0007_password_reset_and_retention.sql =====
-- One-time password reset tokens; raw tokens are never persisted.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_reset_user_idx ON password_reset_tokens(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_expiry_idx ON password_reset_tokens(expires_at) WHERE consumed_at IS NULL;
-- Store a privacy-preserving, hashed IP bucket in the existing limiter table.

-- ===== 0008_payment_reconciliation.sql =====
-- Operational queue for payment operations whose remote outcome could not be confirmed.
CREATE TABLE IF NOT EXISTS payment_reconciliation_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','failed','dismissed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_attempt_at timestamptz,
  resolution_note text,
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_reconciliation_pending_idx
  ON payment_reconciliation_tasks(status, created_at ASC) WHERE status='pending';

CREATE TABLE IF NOT EXISTS payment_reconciliation_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES payment_reconciliation_tasks(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id),
  action text NOT NULL,
  result text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_reconciliation_attempts_task_idx
  ON payment_reconciliation_attempts(task_id, created_at DESC);

-- ===== 0009_automated_manual_deposit_verification.sql =====
-- Auditable identifiers from independently verified bank and blockchain events.
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS verified_transaction_id text;
ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS verification_source text;
CREATE INDEX IF NOT EXISTS deposit_bank_reference_lookup_idx
  ON deposit_submissions (lower(provider_reference)) WHERE method_id='bank_transfer' AND provider_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS deposit_crypto_hash_lookup_idx
  ON deposit_submissions (lower(transaction_hash)) WHERE method_id='manual_crypto' AND transaction_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS deposit_verified_transaction_unique
  ON deposit_submissions (method_id, lower(verified_transaction_id)) WHERE verified_transaction_id IS NOT NULL;

-- ===== 0010_profile_referrals_pricing.sql =====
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

-- ===== 0011_growth_and_operations.sql =====
-- Referral rewards, plans/discounts, 2FA, sessions metadata, favourites, webhooks, support, notifications.
CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO app_settings (key, value) VALUES ('referral_reward_percent', '10'), ('referral_reward_cap_minor', '500'), ('low_balance_minor', '100')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE pricing_plans ADD COLUMN IF NOT EXISTS discount_percent smallint NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 50);
UPDATE pricing_plans SET discount_percent = CASE id WHEN 'pro' THEN 5 WHEN 'business' THEN 10 ELSE 0 END WHERE discount_percent = 0;

ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_id text REFERENCES pricing_plans(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notifications boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret_ciphertext text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_backup_hashes text[] NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_order_limit integer CHECK (daily_order_limit IS NULL OR daily_order_limit >= 0);
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_low_balance_email_at timestamptz;

ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS ip_label text;

ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS notified_at timestamptz;
UPDATE wallet_transactions SET notified_at = now() WHERE notified_at IS NULL;  -- never email historical activity
CREATE INDEX IF NOT EXISTS wallet_transactions_unnotified_idx ON wallet_transactions(created_at) WHERE notified_at IS NULL;

CREATE TABLE IF NOT EXISTS referral_rewards (
  referred_user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  referrer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wallet_transaction_id uuid REFERENCES wallet_transactions(id),
  reward_minor bigint NOT NULL CHECK (reward_minor > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Atomically reward the referrer on the referred user's FIRST posted deposit, whichever payment path posted it.
CREATE OR REPLACE FUNCTION award_referral_reward() RETURNS trigger AS $$
DECLARE
  v_user uuid; v_referrer uuid; v_pct numeric; v_cap bigint; v_reward bigint; v_wallet uuid; v_tx uuid;
BEGIN
  IF NEW.type <> 'deposit' OR NEW.status <> 'posted' OR trim(NEW.currency) <> 'USD' THEN RETURN NEW; END IF;
  SELECT w.user_id INTO v_user FROM wallets w WHERE w.id = NEW.wallet_id;
  SELECT referred_by INTO v_referrer FROM users WHERE id = v_user;
  IF v_referrer IS NULL OR v_referrer = v_user THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM referral_rewards WHERE referred_user_id = v_user) THEN RETURN NEW; END IF;
  SELECT value::numeric INTO v_pct FROM app_settings WHERE key = 'referral_reward_percent';
  SELECT value::bigint INTO v_cap FROM app_settings WHERE key = 'referral_reward_cap_minor';
  v_reward := LEAST(COALESCE(v_cap, 500), FLOOR(NEW.amount_minor * COALESCE(v_pct, 10) / 100));
  IF v_reward <= 0 THEN RETURN NEW; END IF;
  INSERT INTO wallets (user_id, currency) VALUES (v_referrer, 'USD') ON CONFLICT (user_id) DO NOTHING;
  SELECT id INTO v_wallet FROM wallets WHERE user_id = v_referrer AND trim(currency) = 'USD';
  IF v_wallet IS NULL THEN RETURN NEW; END IF;
  INSERT INTO wallet_transactions (wallet_id, type, amount_minor, currency, status, idempotency_key, description, reference_type, reference_id)
  VALUES (v_wallet, 'referral', v_reward, 'USD', 'posted', 'referral:' || v_user::text, 'Referral reward', 'referral', v_user::text)
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO v_tx;
  IF v_tx IS NOT NULL THEN
    INSERT INTO ledger_entries (wallet_id, transaction_id, entry_type, amount_minor, currency) VALUES (v_wallet, v_tx, 'credit', v_reward, 'USD');
    INSERT INTO referral_rewards (referred_user_id, referrer_id, wallet_transaction_id, reward_minor) VALUES (v_user, v_referrer, v_tx, v_reward) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS wallet_transactions_referral_reward ON wallet_transactions;
CREATE TRIGGER wallet_transactions_referral_reward AFTER INSERT ON wallet_transactions FOR EACH ROW EXECUTE FUNCTION award_referral_reward();

CREATE TABLE IF NOT EXISTS user_favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('country','service')),
  value text NOT NULL CHECK (length(value) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, value)
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  url text NOT NULL CHECK (url ~ '^https://'),
  secret_ciphertext text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  last_status integer,
  last_delivery_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (length(subject) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON support_tickets(status, updated_at DESC);
CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  is_staff boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON support_messages(ticket_id, created_at);
UPDATE users SET plan_id='basic' WHERE plan_id IS NULL AND EXISTS (SELECT 1 FROM pricing_plans WHERE id='basic');

-- ===== 0012_landing_content.sql =====
-- Admin-editable landing page content: FAQ entries and featured countries.
CREATE TABLE IF NOT EXISTS landing_faqs (
  id serial PRIMARY KEY,
  question text NOT NULL CHECK (length(question) BETWEEN 3 AND 160),
  answer text NOT NULL CHECK (length(answer) BETWEEN 3 AND 1200),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS landing_countries (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true
);
INSERT INTO landing_countries (code, sort_order) SELECT c, o FROM (VALUES ('US',1),('CA',2),('GB',3),('DE',4),('AU',5)) AS v(c,o)
  WHERE NOT EXISTS (SELECT 1 FROM landing_countries);

-- ===== record applied migrations =====
INSERT INTO getotp_schema_migrations(name) VALUES ('0001_initial.sql'), ('0002_payment_method_settings.sql'), ('0003_auth_sessions.sql'), ('0004_durable_wallet_orders.sql'), ('0005_paystack_checkout.sql'), ('0006_manual_deposit_review.sql'), ('0007_password_reset_and_retention.sql'), ('0008_payment_reconciliation.sql'), ('0009_automated_manual_deposit_verification.sql'), ('0010_profile_referrals_pricing.sql'), ('0011_growth_and_operations.sql'), ('0012_landing_content.sql'), ('0013_sms_provider_routing.sql'), ('0014_minimum_deposit_policy.sql'), ('0015_financial_integrity.sql'), ('0016_financial_consistency.sql') ON CONFLICT DO NOTHING;


-- ===== 0013_sms_provider_routing.sql =====
-- Configurable provider order. Provider secrets remain in the deployment secret store.
INSERT INTO providers (internal_key, status)
VALUES ('smspool','enabled'), ('juicysms','enabled'), ('fivesim','disabled')
ON CONFLICT (internal_key) DO NOTHING;

INSERT INTO app_settings (key, value)
VALUES ('sms_provider_routing', '{"primary":"smspool","fallbacks":["juicysms"]}')
ON CONFLICT (key) DO NOTHING;

-- ===== 0014_minimum_deposit_policy.sql =====
INSERT INTO app_settings (key, value)
VALUES ('minimum_deposit_minor', '1000')
ON CONFLICT (key) DO NOTHING;

-- ===== 0015_financial_integrity.sql =====
-- Financial integrity hardening: posted wallet movements are append-only and must match
-- their parent transaction. Payment credits must originate from verified server-side flows.

CREATE OR REPLACE FUNCTION getotp_validate_ledger_entry() RETURNS trigger AS $$
DECLARE
  v_wallet uuid;
  v_type text;
  v_amount bigint;
  v_currency char(3);
  v_status text;
BEGIN
  SELECT wallet_id, type, amount_minor, currency, status
    INTO v_wallet, v_type, v_amount, v_currency, v_status
    FROM wallet_transactions WHERE id = NEW.transaction_id FOR KEY SHARE;
  IF v_wallet IS NULL THEN
    RAISE EXCEPTION 'ledger_transaction_missing';
  END IF;
  IF v_status <> 'posted' OR NEW.wallet_id <> v_wallet OR NEW.amount_minor <> v_amount OR trim(NEW.currency) <> trim(v_currency) THEN
    RAISE EXCEPTION 'ledger_entry_does_not_match_transaction';
  END IF;
  IF (v_type IN ('deposit','refund','referral') AND NEW.entry_type <> 'credit') OR
     (v_type = 'purchase' AND NEW.entry_type <> 'debit') THEN
    RAISE EXCEPTION 'ledger_entry_direction_invalid';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_ledger_entry_validate ON ledger_entries;
CREATE TRIGGER wallet_ledger_entry_validate
  BEFORE INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION getotp_validate_ledger_entry();

CREATE OR REPLACE FUNCTION getotp_reject_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'wallet_ledger_is_append_only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_ledger_entry_no_update ON ledger_entries;
CREATE TRIGGER wallet_ledger_entry_no_update
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION getotp_reject_ledger_mutation();

-- Keep operational notification metadata mutable, but freeze all money-bearing fields.
CREATE OR REPLACE FUNCTION getotp_freeze_wallet_transaction_financials() RETURNS trigger AS $$
BEGIN
  IF OLD.wallet_id IS DISTINCT FROM NEW.wallet_id OR
     OLD.type IS DISTINCT FROM NEW.type OR
     OLD.amount_minor IS DISTINCT FROM NEW.amount_minor OR
     OLD.currency IS DISTINCT FROM NEW.currency OR
     OLD.status IS DISTINCT FROM NEW.status OR
     OLD.reference_type IS DISTINCT FROM NEW.reference_type OR
     OLD.reference_id IS DISTINCT FROM NEW.reference_id OR
     OLD.idempotency_key IS DISTINCT FROM NEW.idempotency_key OR
     OLD.description IS DISTINCT FROM NEW.description OR
     OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'wallet_transaction_financial_fields_are_immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_transaction_financials_immutable ON wallet_transactions;
CREATE TRIGGER wallet_transaction_financials_immutable
  BEFORE UPDATE ON wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION getotp_freeze_wallet_transaction_financials();

CREATE OR REPLACE FUNCTION getotp_reject_wallet_transaction_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'wallet_transactions_cannot_be_deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_transaction_no_delete ON wallet_transactions;
CREATE TRIGGER wallet_transaction_no_delete
  BEFORE DELETE ON wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION getotp_reject_wallet_transaction_delete();

-- A submitted manual-deposit reference is not proof of settlement. The admin review
-- endpoint is rejection-only; these columns are populated only by signed settlement hooks.
COMMENT ON COLUMN deposit_submissions.verified_transaction_id IS 'Set only by independently verified signed bank/blockchain settlement webhook.';
COMMENT ON COLUMN deposit_submissions.verification_source IS 'Trusted settlement source; customer/admin-entered values are never accepted.';


-- ===== 0016_financial_consistency.sql =====
-- Enforce one balanced, correctly sourced ledger movement for every posted transaction.
-- This is deliberately strict: reconcile any pre-existing anomalies before applying.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM wallet_transactions wt
    LEFT JOIN ledger_entries le ON le.transaction_id=wt.id
    WHERE wt.status='posted'
    GROUP BY wt.id
    HAVING count(le.id) <> 1
       OR COALESCE(bool_and(le.wallet_id=wt.wallet_id AND le.amount_minor=wt.amount_minor AND trim(le.currency)=trim(wt.currency)),false)=false
       OR COALESCE(bool_and((wt.type IN ('deposit','refund','referral') AND le.entry_type='credit') OR (wt.type='purchase' AND le.entry_type='debit')),false)=false
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: posted wallet transactions have missing, duplicate, or mismatched ledger entries';
  END IF;
  IF EXISTS (
    SELECT 1 FROM wallet_transactions wt WHERE wt.status='posted' AND wt.type='deposit' AND NOT (
      (wt.reference_type='payment' AND EXISTS (SELECT 1 FROM payments p WHERE p.id::text=wt.reference_id AND p.user_id=(SELECT user_id FROM wallets WHERE id=wt.wallet_id) AND p.status='paid' AND p.amount_minor=wt.amount_minor AND trim(p.currency)=trim(wt.currency))) OR
      (wt.reference_type='manual_deposit' AND EXISTS (SELECT 1 FROM deposit_submissions d WHERE d.id::text=wt.reference_id AND d.user_id=(SELECT user_id FROM wallets WHERE id=wt.wallet_id) AND d.status='confirmed' AND d.verified_transaction_id IS NOT NULL AND d.verification_source IS NOT NULL AND d.amount_minor=wt.amount_minor AND trim(d.currency)=trim(wt.currency)))
    )
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: posted deposit credit has no matching verified settlement';
  END IF;
  IF EXISTS (
    SELECT 1 FROM wallet_transactions wt JOIN ledger_entries le ON le.transaction_id=wt.id
     WHERE wt.status<>'posted'
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: non-posted wallet transaction has ledger entries';
  END IF;
  IF EXISTS (
    SELECT 1 FROM payments p WHERE p.status='paid' AND NOT EXISTS (
      SELECT 1 FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
       JOIN ledger_entries le ON le.transaction_id=wt.id
      WHERE wt.type='deposit' AND wt.status='posted' AND wt.reference_type='payment' AND wt.reference_id=p.id::text
        AND w.user_id=p.user_id AND wt.amount_minor=p.amount_minor AND trim(wt.currency)=trim(p.currency)
        AND le.entry_type='credit' AND le.amount_minor=p.amount_minor
    )
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: paid provider payment has no matching wallet credit';
  END IF;
  IF EXISTS (
    SELECT 1 FROM deposit_submissions d WHERE d.status='confirmed' AND (
      d.verified_transaction_id IS NULL OR d.verification_source IS NULL OR NOT EXISTS (
        SELECT 1 FROM wallet_transactions wt JOIN wallets w ON w.id=wt.wallet_id
         JOIN ledger_entries le ON le.transaction_id=wt.id
        WHERE wt.type='deposit' AND wt.status='posted' AND wt.reference_type='manual_deposit' AND wt.reference_id=d.id::text
          AND w.user_id=d.user_id AND wt.amount_minor=d.amount_minor AND trim(wt.currency)=trim(d.currency)
          AND le.entry_type='credit' AND le.amount_minor=d.amount_minor
      )
    )
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: confirmed manual deposit has no matching verified wallet credit';
  END IF;
  IF EXISTS (
    SELECT 1 FROM wallets w
    LEFT JOIN ledger_entries le ON le.wallet_id=w.id
    LEFT JOIN wallet_transactions wt ON wt.id=le.transaction_id AND wt.status='posted'
    GROUP BY w.id
    HAVING COALESCE(sum(CASE WHEN wt.id IS NULL THEN 0 WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0) < 0
  ) THEN
    RAISE EXCEPTION 'financial_integrity_preflight_failed: negative wallet balance detected';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ledger_one_entry_per_transaction_unique
  ON ledger_entries(transaction_id);

CREATE OR REPLACE FUNCTION getotp_guard_wallet_ledger_insert() RETURNS trigger AS $$
DECLARE
  v_type text;
  v_wallet uuid;
  v_balance numeric;
BEGIN
  SELECT wallet_id,type INTO v_wallet,v_type
    FROM wallet_transactions WHERE id=NEW.transaction_id FOR KEY SHARE;
  IF v_wallet IS NULL OR v_wallet <> NEW.wallet_id THEN
    RAISE EXCEPTION 'ledger_wallet_transaction_mismatch';
  END IF;
  IF (v_type IN ('deposit','refund','referral') AND NEW.entry_type <> 'credit') OR
     (v_type='purchase' AND NEW.entry_type <> 'debit') OR
     v_type='adjustment' THEN
    RAISE EXCEPTION 'ledger_entry_direction_invalid_or_unsupported';
  END IF;
  IF NEW.entry_type='debit' THEN
    -- Serialize all debits/credits for this wallet before checking the available balance.
    PERFORM 1 FROM wallets WHERE id=NEW.wallet_id FOR UPDATE;
    SELECT COALESCE(sum(CASE WHEN le.entry_type='credit' THEN le.amount_minor ELSE -le.amount_minor END),0)
      INTO v_balance
      FROM ledger_entries le JOIN wallet_transactions wt ON wt.id=le.transaction_id
     WHERE le.wallet_id=NEW.wallet_id AND trim(le.currency)=trim(NEW.currency) AND wt.status='posted';
    IF v_balance < NEW.amount_minor THEN
      RAISE EXCEPTION 'wallet_insufficient_funds_at_ledger';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_ledger_insert_guard ON ledger_entries;
CREATE TRIGGER wallet_ledger_insert_guard
  BEFORE INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION getotp_guard_wallet_ledger_insert();

CREATE OR REPLACE FUNCTION getotp_check_wallet_transaction_at_commit() RETURNS trigger AS $$
DECLARE
  v_user uuid;
  v_count integer;
  v_entry record;
  v_payment record;
  v_deposit record;
  v_order record;
BEGIN
  -- Operational notification metadata may change after posting; it must not re-run settlement checks.
  IF TG_OP='UPDATE' AND OLD.wallet_id IS NOT DISTINCT FROM NEW.wallet_id AND OLD.type IS NOT DISTINCT FROM NEW.type AND
     OLD.amount_minor IS NOT DISTINCT FROM NEW.amount_minor AND OLD.currency IS NOT DISTINCT FROM NEW.currency AND
     OLD.status IS NOT DISTINCT FROM NEW.status AND OLD.reference_type IS NOT DISTINCT FROM NEW.reference_type AND
     OLD.reference_id IS NOT DISTINCT FROM NEW.reference_id AND OLD.idempotency_key IS NOT DISTINCT FROM NEW.idempotency_key THEN
    RETURN NEW;
  END IF;
  SELECT user_id INTO v_user FROM wallets WHERE id=NEW.wallet_id;
  SELECT count(*) INTO v_count FROM ledger_entries WHERE transaction_id=NEW.id;
  IF NEW.status='posted' THEN
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'posted_wallet_transaction_requires_exactly_one_ledger_entry';
    END IF;
    SELECT wallet_id,entry_type,amount_minor,currency INTO v_entry
      FROM ledger_entries WHERE transaction_id=NEW.id;
    IF v_entry.wallet_id <> NEW.wallet_id OR v_entry.amount_minor <> NEW.amount_minor OR trim(v_entry.currency) <> trim(NEW.currency) THEN
      RAISE EXCEPTION 'wallet_transaction_ledger_mismatch';
    END IF;
    IF (NEW.type IN ('deposit','refund','referral') AND v_entry.entry_type <> 'credit') OR
       (NEW.type='purchase' AND v_entry.entry_type <> 'debit') OR NEW.type='adjustment' THEN
      RAISE EXCEPTION 'wallet_transaction_type_not_allowed';
    END IF;

    IF NEW.type='deposit' AND NEW.reference_type='payment' THEN
      SELECT user_id,amount_minor,currency,status INTO v_payment
        FROM payments WHERE id::text=NEW.reference_id;
      IF NOT FOUND OR v_payment.user_id <> v_user OR v_payment.amount_minor <> NEW.amount_minor OR
         trim(v_payment.currency) <> trim(NEW.currency) OR v_payment.status <> 'paid' THEN
        RAISE EXCEPTION 'deposit_requires_matching_paid_provider_payment';
      END IF;
    ELSIF NEW.type='deposit' AND NEW.reference_type='manual_deposit' THEN
      SELECT user_id,amount_minor,currency,status,verified_transaction_id,verification_source INTO v_deposit
        FROM deposit_submissions WHERE id::text=NEW.reference_id;
      IF NOT FOUND OR v_deposit.user_id <> v_user OR v_deposit.amount_minor <> NEW.amount_minor OR
         trim(v_deposit.currency) <> trim(NEW.currency) OR v_deposit.status <> 'confirmed' OR
         v_deposit.verified_transaction_id IS NULL OR v_deposit.verification_source IS NULL THEN
        RAISE EXCEPTION 'manual_deposit_requires_verified_settlement_record';
      END IF;
    ELSIF NEW.type='deposit' THEN
      RAISE EXCEPTION 'deposit_source_not_allowed';
    END IF;

    IF NEW.type='purchase' THEN
      SELECT user_id,price_minor,currency INTO v_order FROM orders WHERE idempotency_key=NEW.reference_id;
      IF NOT FOUND OR v_order.user_id <> v_user OR v_order.price_minor <> NEW.amount_minor OR trim(v_order.currency) <> trim(NEW.currency) THEN
        RAISE EXCEPTION 'purchase_requires_matching_order';
      END IF;
    ELSIF NEW.type='refund' THEN
      SELECT user_id,price_minor,currency,status INTO v_order FROM orders WHERE id::text=NEW.reference_id;
      IF NOT FOUND OR v_order.user_id <> v_user OR v_order.price_minor <> NEW.amount_minor OR trim(v_order.currency) <> trim(NEW.currency) OR v_order.status <> 'refunded' THEN
        RAISE EXCEPTION 'refund_requires_matching_refunded_order';
      END IF;
    ELSIF NEW.type='referral' THEN
      IF NOT EXISTS (SELECT 1 FROM referral_rewards WHERE wallet_transaction_id=NEW.id AND referrer_id=v_user AND reward_minor=NEW.amount_minor) THEN
        RAISE EXCEPTION 'referral_credit_requires_matching_reward_record';
      END IF;
    END IF;
  ELSIF v_count <> 0 THEN
    RAISE EXCEPTION 'nonposted_wallet_transaction_must_not_have_ledger_entries';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_transaction_ledger_consistency ON wallet_transactions;
CREATE CONSTRAINT TRIGGER wallet_transaction_ledger_consistency
  AFTER INSERT OR UPDATE ON wallet_transactions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION getotp_check_wallet_transaction_at_commit();

-- A verified payment identifier may only ever fund one payment record. The original table
-- already has UNIQUE(provider, provider_payment_id); this explicit index documents the invariant.
CREATE INDEX IF NOT EXISTS payments_paid_audit_idx
  ON payments(provider, status, updated_at DESC);
