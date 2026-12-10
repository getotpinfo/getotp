import { getPool } from '@/lib/db/pool';
export { meetsDepositRequirement } from './deposit-policy';

/** Minimum cumulative verified customer deposit in USD minor units. Defaults to $10.00. */
export async function readMinimumDepositMinor(): Promise<number> {
  const result = await getPool().query<{ value: string }>("SELECT value FROM app_settings WHERE key='minimum_deposit_minor'");
  const value = Number(result.rows[0]?.value ?? 1000);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw new Error('minimum_deposit_policy_invalid');
  return value;
}

