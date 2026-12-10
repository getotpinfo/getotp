ALTER TABLE deposit_submissions ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS deposit_submissions_user_idempotency_unique
  ON deposit_submissions(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS deposit_submissions_method_status_idx
  ON deposit_submissions(method_id, status, created_at DESC);
