// Disposable wallets: throwaway keypairs made and kept in this browser.
// The main wallet only ever sends them plain USDC; they sign the trades and hold the coins.
// Keys never leave the browser except in the backup file the user downloads.
import { Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { api, signAndSend } from './api';

const KEY = 'qpad.disposable.v1';
export type Disposable = { address: string; secret: number[]; label: string; createdAt: number; backedUp: boolean };
export type Balances = { address: string; sol: number; usdc: number; emptyAccounts: number;
  tokens: { mint: string; amount: number; name: string | null; symbol: string | null; image: string | null; onQpad: boolean }[] };

const listeners = new Set<() => void>();
export const onChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function list(): Disposable[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(all: Disposable[]) {
  localStorage.setItem(KEY, JSON.stringify(all)); // throws if storage is blocked: callers show the error
  listeners.forEach((f) => f());
}
export const storageWorks = () => { try { localStorage.setItem(KEY + '.t', '1'); localStorage.removeItem(KEY + '.t'); return true; } catch { return false; } };

export function create(): Disposable {
  const kp = Keypair.generate();
  const all = list();
  const d: Disposable = { address: kp.publicKey.toBase58(), secret: Array.from(kp.secretKey), label: `Disposable ${all.length + 1}`, createdAt: Date.now(), backedUp: false };
  write([...all, d]);
  return d;
}
export function markBackedUp(address: string) { write(list().map((d) => (d.address === address ? { ...d, backedUp: true } : d))); }
export function remove(address: string) { write(list().filter((d) => d.address !== address)); }

/** Restore from a backup file or a pasted private key (base58 or a JSON byte array). */
export function restore(text: string): Disposable {
  const t = text.trim();
  let bytes: Uint8Array;
  try {
    const j = t.startsWith('{') || t.startsWith('[') ? JSON.parse(t) : null;
    const arr = Array.isArray(j) ? j : j?.secretKey;
    bytes = arr ? Uint8Array.from(arr) : bs58.decode(t);
  } catch { throw new Error('That is not a valid backup.'); }
  let kp: Keypair;
  try { kp = Keypair.fromSecretKey(bytes); } catch { throw new Error('That is not a valid backup.'); }
  const all = list(), address = kp.publicKey.toBase58();
  const had = all.find((d) => d.address === address);
  if (had) return had;
  const d: Disposable = { address, secret: Array.from(kp.secretKey), label: `Disposable ${all.length + 1}`, createdAt: Date.now(), backedUp: true };
  write([...all, d]);
  return d;
}

export const keypair = (d: Disposable) => Keypair.fromSecretKey(Uint8Array.from(d.secret));
export const privateKey = (d: Disposable) => bs58.encode(Uint8Array.from(d.secret));

/** Downloads the backup: a small JSON file that this page, Phantom or Solflare can import. */
export function downloadBackup(d: Disposable) {
  const body = JSON.stringify({ app: 'qpad', kind: 'disposable-wallet', address: d.address, privateKey: privateKey(d), secretKey: d.secret, createdAt: d.createdAt }, null, 2);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  a.download = `qpad-disposable-${d.address.slice(0, 6)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Signs with the disposable key, in the browser. Same shape as a wallet's signTransaction. */
export const signer = (d: Disposable) => async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
  const kp = keypair(d);
  if (tx instanceof VersionedTransaction) tx.sign([kp]); else tx.partialSign(kp);
  return tx;
};

export const balances = (address: string) => api<Balances>(`/api/disposable/${address}`);

/** Send what the disposable wallet holds back to a main wallet. */
export async function sweep(d: Disposable, to: string, what: 'usdc' | 'token' | 'tokens' | 'sol', mint?: string) {
  for (let i = 0; i < 6; i++) {
    const b = await api<{ txs: string[]; more?: boolean }>('/api/disposable/sweep/build', { disposable: d.address, to, what, mint });
    await signAndSend(b.txs, signer(d), { kind: 'disposable-sweep' });
    if (!b.more) break;
  }
}
