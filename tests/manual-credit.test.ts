import test from 'node:test';
import assert from 'node:assert/strict';
import { creditVerifiedManualDeposit } from '../lib/payments/manual-credit.ts';

function fakeClient(mode: 'new' | 'duplicate' | 'conflict') {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes('INSERT INTO wallet_transactions')) {
        return { rows: mode === 'new' ? [{ id: 'tx-1' }] : [], rowCount: mode === 'new' ? 1 : 0 };
      }
      if (sql.includes('SELECT id,wallet_id,type,amount_minor,currency,status,reference_type,reference_id')) {
        return { rows: mode === 'conflict' ? [{ id: 'tx-1', wallet_id: 'wallet-other', type: 'deposit', amount_minor: '2500', currency: 'USD', status: 'posted', reference_type: 'manual_deposit', reference_id: 'deposit-1' }] : [{ id: 'tx-1', wallet_id: 'wallet-1', type: 'deposit', amount_minor: '2500', currency: 'USD', status: 'posted', reference_type: 'manual_deposit', reference_id: 'deposit-1' }] };
      }
      if (sql.includes('SELECT wallet_id,entry_type,amount_minor,currency')) {
        return { rows: [{ wallet_id: 'wallet-1', entry_type: 'credit', amount_minor: '2500', currency: 'USD' }] };
      }
      return { rows: [], rowCount: 1 };
    },
  };
  return { client: client as never, calls };
}

test('manual settlement credits a wallet and creates one ledger entry', async () => {
  const { client, calls } = fakeClient('new');
  const result = await creditVerifiedManualDeposit(client, { walletId: 'wallet-1', depositId: 'deposit-1', amountMinor: 2500, idempotencyKey: 'bank-transfer:abc', description: 'verified bank transfer' });
  assert.deepEqual(result, { credited: true, duplicate: false });
  assert.equal(calls.filter(sql => sql.includes('INSERT INTO ledger_entries')).length, 1);
});

test('an exact retry is treated as duplicate only after ledger validation', async () => {
  const { client, calls } = fakeClient('duplicate');
  const result = await creditVerifiedManualDeposit(client, { walletId: 'wallet-1', depositId: 'deposit-1', amountMinor: 2500, idempotencyKey: 'bank-transfer:abc', description: 'verified bank transfer' });
  assert.deepEqual(result, { credited: false, duplicate: true });
  assert.equal(calls.filter(sql => sql.includes('INSERT INTO ledger_entries')).length, 0);
});

test('an idempotency collision belonging to another wallet is rejected', async () => {
  const { client } = fakeClient('conflict');
  await assert.rejects(() => creditVerifiedManualDeposit(client, { walletId: 'wallet-1', depositId: 'deposit-1', amountMinor: 2500, idempotencyKey: 'bank-transfer:abc', description: 'verified bank transfer' }), /manual_deposit_idempotency_conflict/);
});
