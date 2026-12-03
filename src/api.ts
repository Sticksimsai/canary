import { Transaction } from '@solana/web3.js';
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
  price?: number; marketCap?: number; raised?: number; progress?: number; migrated?: boolean; volume?: number;
};

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

type Signer = (tx: Transaction) => Promise<Transaction>;
export async function signAndSend(b64: string, signTransaction: Signer, extra: Record<string, unknown> = {}) {
  const tx = Transaction.from(Buffer.from(b64, 'base64'));
  const signed = await signTransaction(tx);
  const raw = signed.serialize({ requireAllSignatures: true }).toString('base64');
  return api<{ signature: string }>('/api/send', { tx: raw, ...extra });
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
