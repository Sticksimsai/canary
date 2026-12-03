import type { PublicKey, TransactionInstruction } from '@solana/web3.js';

type Key = PublicKey | string;
type Amount = bigint | number | string;

export const HOME_CHANGE_DELAY: number;
export function vaultAddress(programId: Key, owner: Key): PublicKey;
export function traderAddress(programId: Key, owner: Key): PublicKey;
export function vaultAta(trader: Key, mint: Key, tokenProgram?: PublicKey): PublicKey;
export const TRADER_FLOAT_LAMPORTS: number;
export function phraseHash(vault: Key, phrase: string): string;
export function normalisePhrase(p: string): string;
export function decodeVault(data: Uint8Array): {
  owner: string; home: string; phraseHash: string; pendingHome: string | null; pendingSince: number; openedAt: number;
};
export function openVaultIx(programId: Key, owner: Key, home: Key, phraseHashHex: string): TransactionInstruction;
export function tradeIx(programId: Key, o: {
  side: 'buy' | 'sell'; owner: Key; quoteMint: Key; baseMint: Key; ownerQuote?: Key; homeQuote?: Key;
  amount: Amount; minOut: Amount; launchlabIx: TransactionInstruction; baseTokenProgram?: PublicKey;
}): TransactionInstruction;
export function withdrawHomeIx(programId: Key, o: { owner: Key; mint: Key; home: Key; amount: Amount; tokenProgram?: PublicKey }): TransactionInstruction;
export function changeHomeWithPhraseIx(programId: Key, owner: Key, phrase: string, newHome: Key, newHashHex: string): TransactionInstruction;
export function requestHomeChangeIx(programId: Key, owner: Key, newHome: Key): TransactionInstruction;
export function finishHomeChangeIx(programId: Key, owner: Key): TransactionInstruction;
export function cancelHomeChangeIx(programId: Key, owner: Key, phrase: string, newHashHex: string): TransactionInstruction;
