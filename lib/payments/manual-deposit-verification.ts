import { createHmac, timingSafeEqual } from 'node:crypto';

export type ManualTransferEvent = {
  id: string;
  status: string;
  reference: string;
  transaction_id: string;
  amount_minor: number;
  currency: string;
};

export type ManualCryptoEvent = {
  id: string;
  status: string;
  transaction_hash: string;
  network: string;
  destination_address: string;
  source_address: string;
  confirmations: number;
  required_confirmations: number;
  amount_minor: number;
  currency: string;
};

export function verifyWebhookHmac(raw: string, signature: string, secret: string): boolean {
  if (!raw || raw.length > 1_000_000 || !signature || !secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function parseWalletMap(raw: string | undefined): Record<string, string> | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length || entries.some(([network, address]) => !/^[a-z0-9_-]{2,32}$/i.test(network) || typeof address !== 'string' || address.trim().length < 8 || address.length > 160)) return null;
    return Object.fromEntries(entries.map(([network, address]) => [network.toLowerCase(), (address as string).trim()]));
  } catch { return null; }
}


const EVM_NETWORKS = new Set(['ethereum', 'polygon', 'arbitrum', 'optimism', 'base', 'avalanche', 'bsc', 'linea', 'zksync']);
export function matchesReceivingAddress(network: string, configuredAddress: string, eventAddress: string): boolean {
  if (EVM_NETWORKS.has(network.toLowerCase()) && /^0x[0-9a-f]{40}$/i.test(configuredAddress) && /^0x[0-9a-f]{40}$/i.test(eventAddress)) {
    return configuredAddress.toLowerCase() === eventAddress.toLowerCase();
  }
  return configuredAddress === eventAddress;
}

export function validAmount(amount: unknown): amount is number {
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 1000 && amount <= 1_000_000;
}
