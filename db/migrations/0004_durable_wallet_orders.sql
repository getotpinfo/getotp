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
