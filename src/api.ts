import { Transaction, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';

export type State = {
  tripwire: string; tripwireAta: string; tripwireSeed: string; tripwireCounter: number;
  bountyUsdc: number; bountyUpdatedAt: number; tripped: boolean; trippedAt: number | null;
  trippedBy: string | null; configKey: string | null; adminWallet: string | null;
  usdcMint: string; coins: number; tickets: number;
};
export type Coin = {
  mint: string; pool: string; creator: string; name: string; symbol: string; description: string;
  image: string; twitter?: string; createdAt: number; launchTx?: string;
  price?: number; marketCap?: number; supply?: number; raised?: number; target?: number; progress?: number; migrated?: boolean;
};

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

type AnyTx = Transaction | VersionedTransaction;
type Signer = <T extends AnyTx>(tx: T) => Promise<T>;
/** Signs and sends each transaction in order (the server builds them; the wallet only signs). */
export async function signAndSend(b64s: string | string[], signTransaction: Signer, extra: Record<string, unknown> = {}) {
  const list = Array.isArray(b64s) ? b64s : [b64s];
  let last: { signature: string } = { signature: '' };
  for (const b of list) {
    const buf = Buffer.from(b, 'base64');
    let tx: AnyTx;
    try { tx = VersionedTransaction.deserialize(buf); } catch { tx = Transaction.from(buf); }
    const signed = await signTransaction(tx);
    const raw = Buffer.from(signed.serialize()).toString('base64');
    last = await api<{ signature: string }>('/api/send', { tx: raw, ...extra });
  }
  return last;
}

export const usd = (n?: number, digits = 0) =>
  n === undefined || Number.isNaN(n) ? '—' : '$' + n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const short = (s: string, n = 4) => `${s.slice(0, n)}…${s.slice(-n)}`;
export const solscan = (s: string, kind: 'tx' | 'account' | 'token' = 'account') => `https://solscan.io/${kind}/${s}`;
export const ago = (t: number) => {
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
export const compact = (n?: number) => {
  if (n === undefined || Number.isNaN(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + n.toFixed(0);
};
