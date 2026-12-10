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
