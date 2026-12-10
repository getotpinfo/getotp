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
