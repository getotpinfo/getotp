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
