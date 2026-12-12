/** Shared, UI-only helpers (formatting). Country metadata: lib/countries.ts. No server imports. */

export type OrderRecord = {
  id: string;
  serviceName: string;
  countryCode: string;
  phoneNumber: string | null;
  priceMinor: number;
  currency: string;
  status: string;
  createdAt: string;
  expiresAt?: string | null;
  messages?: { id: string; body: string; code?: string; receivedAt: string }[];
};

export type WalletTransaction = {
  id: string;
  type: string;
  amountMinor: number;
  currency: string;
  status: string;
  direction?: 'credit' | 'debit';
  description: string | null;
  createdAt: string;
};

export const money = (minor: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);

/** Short, human-friendly order reference such as GT-7842. */
export function orderRef(id: string): string {
  const compact = id.replace(/[^a-z0-9]/gi, '').toUpperCase();
  const digits = compact.replace(/\D/g, '');
  const tail = digits.length >= 4 ? digits.slice(-4) : compact.slice(-4).padStart(4, '0');
  return `GT-${tail}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (Number.isNaN(seconds)) return '';
  if (seconds < 60) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

/** Country metadata now lives in lib/countries.ts (single source of truth); re-exported for existing importers. */
export { COUNTRIES, countryName, countryDial, formatPhoneNumber } from '../countries.ts';

export type StatusTone = 'active' | 'done' | 'expired' | 'wait';
export function statusTone(status: string): StatusTone {
  const s = status.toLowerCase();
  if (['completed', 'complete', 'successful', 'posted', 'paid', 'received', 'sms_received'].includes(s)) return 'done';
  if (['expired', 'failed', 'cancelled', 'canceled', 'refunded', 'reversed'].includes(s)) return 'expired';
  if (['active', 'waiting', 'allocated'].includes(s)) return 'active';
  return 'wait';
}
export const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1).replaceAll('_', ' ');

/** "12:05" style countdown; null once the deadline has passed or is missing. */
export function formatCountdown(expiresAt: string | null | undefined, now = Date.now()): string | null {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/** Statuses for which the provider may still deliver an SMS (and the order can be cancelled). */
export const LIVE_STATUSES = ['active', 'pending', 'sms_received'];
