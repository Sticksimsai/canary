import { Transaction, VersionedTransaction, PublicKey, TransactionInstruction } from '@solana/web3.js';
import { Buffer } from 'buffer';

export type State = {
  tripwire: string; tripwireAta: string; tripwireSeed: string; tripwireCounter: number;
  bountyUsdc: number; bountyUpdatedAt: number; tripped: boolean; trippedAt: number | null;
  trippedBy: string | null; platformId: string | null; platformReady: boolean; adminWallet: string | null;
  usdcMint: string; vaultProgram: string | null; homeChangeDelayHours: number; cluster: string;
  curve: { startMc: number; gradMc: number; raiseUsdc: number; feePct: number };
  coins: number; tickets: number;
};
export type Bag = { mint: string; amount: number; name?: string; symbol?: string; image?: string; price: number | null; valueUsdc: number | null; migrated: boolean };
export type VaultInfo = {
  address: string; exists: boolean; owner?: string; home?: string; phraseHash?: string;
  pendingHome?: string | null; pendingSince?: number; openedAt?: number; readyAt?: number | null; bags?: Bag[];
};
export type Coin = {
  mint: string; poolId: string; creator: string; name: string; symbol: string; description: string;
  image: string; twitter?: string; createdAt: number; launchTx?: string;
  price?: number; marketCap?: number; raised?: number; progress?: number; migrated?: boolean; target?: number;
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
const isVersioned = (buf: Buffer) => { try { VersionedTransaction.deserialize(buf); return (buf[1 + buf[0] * 64] & 0x80) !== 0; } catch { return false; } };
export async function signAndSend(b64: string, signTransaction: Signer, extra: Record<string, unknown> = {}) {
  const buf = Buffer.from(b64, 'base64');
  let raw: string;
  if (isVersioned(buf)) {
    const signed = await signTransaction(VersionedTransaction.deserialize(buf));
    raw = Buffer.from(signed.serialize()).toString('base64');
  } else {
    const signed = await signTransaction(Transaction.from(buf));
    raw = signed.serialize({ requireAllSignatures: true }).toString('base64');
  }
  return api<{ signature: string }>('/api/send', { tx: raw, ...extra });
}
/** Build, sign and send instructions made in the browser (vault setup and home changes). */
export async function sendIxs(ixs: TransactionInstruction[], payer: PublicKey, signTransaction: Signer, extra: Record<string, unknown> = {}) {
  const { blockhash } = await api<{ blockhash: string }>('/api/blockhash');
  const tx = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(...ixs);
  const signed = await signTransaction(tx);
  return api<{ signature: string }>('/api/send', { tx: signed.serialize().toString('base64'), ...extra });
}

export const usd = (n?: number, digits = 0) =>
  n === undefined || Number.isNaN(n) ? '—' : '$' + n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const short = (s: string, n = 4) => `${s.slice(0, n)}…${s.slice(-n)}`;
export const solscan = (s: string, kind: 'tx' | 'account' | 'token' = 'account') => `https://solscan.io/${kind}/${s}${(window as any).__cluster === 'devnet' ? '?cluster=devnet' : ''}`;
export const tokens = (n?: number) => n === undefined ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const ago = (t: number) => {
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};
