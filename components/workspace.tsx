'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { money, type OrderRecord, type WalletTransaction } from '@/lib/ui/format';

export type WorkspaceUser = { id: string; name: string; email: string; role: string; planId?: string | null; planName?: string | null; discountPercent?: number; twoFactorEnabled?: boolean; permissions?: string[] } | null;

type WorkspaceState = {
  user: WorkspaceUser;
  balanceMinor: number;
  /** Formatted balance, or an em dash while loading or if the wallet could not be read (never a made-up $0.00). */
  balanceText: string;
  walletOk: boolean;
  currency: string;
  orders: OrderRecord[];
  transactions: WalletTransaction[];
  loaded: boolean;
  refresh: () => Promise<void>;
};

const Ctx = createContext<WorkspaceState | null>(null);

async function getJson(url: string) {
  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    return response.ok ? data : null;
  } catch { return null; }
}

/** Loads the signed-in user, wallet and orders once and shares them with every dashboard page. */
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<WorkspaceUser>(null);
  const [balanceMinor, setBalance] = useState(0);
  const [currency, setCurrency] = useState('USD');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [walletOk, setWalletOk] = useState(false);

  const refresh = useCallback(async () => {
    const [me, wallet, orderData] = await Promise.all([getJson('/api/auth/me'), getJson('/api/wallet'), getJson('/api/orders')]);
    if (me) setUser(me.user ?? null);
    setWalletOk(Boolean(wallet && typeof wallet.balanceMinor === 'number') || Boolean(orderData && typeof orderData.balanceMinor === 'number'));
    if (wallet) {
      if (typeof wallet.balanceMinor === 'number') setBalance(wallet.balanceMinor);
      if (typeof wallet.currency === 'string') setCurrency(wallet.currency);
      setTransactions(Array.isArray(wallet.transactions) ? wallet.transactions : []);
    }
    if (orderData) {
      setOrders(Array.isArray(orderData.orders) ? orderData.orders : []);
      if (!wallet && typeof orderData.balanceMinor === 'number') setBalance(orderData.balanceMinor);
    }
    setLoaded(true);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const balanceText = loaded && walletOk ? money(balanceMinor, currency) : '—';
  const value = useMemo(() => ({ user, balanceMinor, balanceText, walletOk, currency, orders, transactions, loaded, refresh }), [user, balanceMinor, balanceText, walletOk, currency, orders, transactions, loaded, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): WorkspaceState {
  const value = useContext(Ctx);
  if (!value) throw new Error('useWorkspace must be used inside the dashboard layout');
  return value;
}
