// Canary vault instruction builders, shared by the server and the browser.
// Mirrors programs/canary-vault/src/lib.rs. Anchor encoding: 8-byte sha256("global:<name>") prefix, then borsh args.
import { PublicKey, TransactionInstruction, SystemProgram } from '@solana/web3.js'
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { sha256 } from '@noble/hashes/sha2.js'
import { Buffer } from 'buffer'

export const HOME_CHANGE_DELAY = 72 * 3600
const enc = new TextEncoder()
const disc = (name) => Buffer.from(sha256(enc.encode(`global:${name}`)).slice(0, 8))
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }
const str = (s) => { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]) }
const hex32 = (h) => { const b = Buffer.from(h, 'hex'); if (b.length !== 32) throw new Error('bad hash'); return b }

export const vaultAddress = (programId, owner) =>
  PublicKey.findProgramAddressSync([Buffer.from('vault'), new PublicKey(owner).toBuffer()], new PublicKey(programId))[0]
/** The vault's keyless trader: owns the bag token accounts and signs LaunchLab trades. */
export const traderAddress = (programId, owner) =>
  PublicKey.findProgramAddressSync([Buffer.from('trader'), vaultAddress(programId, owner).toBuffer()], new PublicKey(programId))[0]
/** A bag's token account: the trader's associated token account for that mint. */
export const vaultAta = (trader, mint, tokenProgram = TOKEN_PROGRAM_ID) =>
  getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(trader), true, tokenProgram)
/** SOL the trader keeps so it can pay rent if LaunchLab opens a fee account mid-trade. */
export const TRADER_FLOAT_LAMPORTS = 5_000_000

/** sha256("canary-vault-v1|" || vault bytes || "|" || phrase), hex. Only the hash ever goes on-chain until a rescue. */
export function phraseHash(vault, phrase) {
  const v = new PublicKey(vault).toBytes()
  const p = enc.encode(normalisePhrase(phrase))
  const pre = new Uint8Array(16 + 32 + 1 + p.length)
  pre.set(enc.encode('canary-vault-v1|'), 0); pre.set(v, 16); pre.set(enc.encode('|'), 48); pre.set(p, 49)
  return Buffer.from(sha256(pre)).toString('hex')
}
export const normalisePhrase = (p) => String(p).trim().toLowerCase().split(/\s+/).join(' ')

// Vault account layout: disc(8) owner(32) home(32) phrase_hash(32) pending_home(32) pending_since(i64) opened_at(i64) bump(u8)
export function decodeVault(data) {
  const d = Buffer.from(data)
  const pk = (o) => new PublicKey(d.subarray(o, o + 32))
  const pending = pk(104)
  return {
    owner: pk(8).toBase58(), home: pk(40).toBase58(), phraseHash: d.subarray(72, 104).toString('hex'),
    pendingHome: pending.equals(PublicKey.default) ? null : pending.toBase58(),
    pendingSince: Number(d.readBigInt64LE(136)), openedAt: Number(d.readBigInt64LE(144)),
  }
}

export function openVaultIx(programId, owner, home, phraseHashHex) {
  const pid = new PublicKey(programId), o = new PublicKey(owner)
  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: o, isSigner: true, isWritable: true },
      { pubkey: vaultAddress(pid, o), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc('open_vault'), new PublicKey(home).toBuffer(), hex32(phraseHashHex)]),
  })
}

/**
 * Buy or sell through the vault. `launchlabIx` is LaunchLab's own buy/sell instruction built
 * with the vault as the trader; its accounts are passed through as-is and the vault program
 * checks every one that matters.
 */
export function tradeIx(programId, { side, owner, quoteMint, baseMint, ownerQuote, homeQuote, amount, minOut, launchlabIx, baseTokenProgram = TOKEN_PROGRAM_ID }) {
  const pid = new PublicKey(programId), o = new PublicKey(owner)
  const vault = vaultAddress(pid, o), trader = traderAddress(pid, o)
  const none = { pubkey: pid, isSigner: false, isWritable: false }
  const buy = side === 'buy'
  const keys = [
    { pubkey: o, isSigner: true, isWritable: false },
    { pubkey: vault, isSigner: false, isWritable: false },
    { pubkey: trader, isSigner: false, isWritable: true },
    { pubkey: new PublicKey(quoteMint), isSigner: false, isWritable: false },
    { pubkey: new PublicKey(baseMint), isSigner: false, isWritable: false },
    { pubkey: vaultAta(trader, quoteMint), isSigner: false, isWritable: true },
    { pubkey: vaultAta(trader, baseMint, baseTokenProgram), isSigner: false, isWritable: true },
    buy ? { pubkey: new PublicKey(ownerQuote), isSigner: false, isWritable: true } : none,
    buy ? none : { pubkey: new PublicKey(homeQuote), isSigner: false, isWritable: true },
    { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    { pubkey: baseTokenProgram, isSigner: false, isWritable: false },
    { pubkey: launchlabIx.programId, isSigner: false, isWritable: false },
    ...launchlabIx.keys.map((k) => ({ ...k, isSigner: false })),
  ]
  return new TransactionInstruction({ programId: pid, keys, data: Buffer.concat([disc(side), u64(amount), u64(minOut)]) })
}

export function withdrawHomeIx(programId, { owner, mint, home, amount, tokenProgram = TOKEN_PROGRAM_ID }) {
  const pid = new PublicKey(programId), o = new PublicKey(owner)
  const vault = vaultAddress(pid, o), trader = traderAddress(pid, o)
  return new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: o, isSigner: true, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: false },
      { pubkey: trader, isSigner: false, isWritable: false },
      { pubkey: new PublicKey(mint), isSigner: false, isWritable: false },
      { pubkey: vaultAta(trader, mint, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(home), true, tokenProgram), isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc('withdraw_home'), u64(amount)]),
  })
}

function ownerIx(programId, owner, name, args) {
  const pid = new PublicKey(programId), o = new PublicKey(owner)
  return new TransactionInstruction({
    programId: pid,
    keys: [{ pubkey: o, isSigner: true, isWritable: false }, { pubkey: vaultAddress(pid, o), isSigner: false, isWritable: true }],
    data: Buffer.concat([disc(name), ...args]),
  })
}
export const changeHomeWithPhraseIx = (pid, owner, phrase, newHome, newHashHex) =>
  ownerIx(pid, owner, 'change_home_with_phrase', [str(normalisePhrase(phrase)), new PublicKey(newHome).toBuffer(), hex32(newHashHex)])
export const requestHomeChangeIx = (pid, owner, newHome) => ownerIx(pid, owner, 'request_home_change', [new PublicKey(newHome).toBuffer()])
export const finishHomeChangeIx = (pid, owner) => ownerIx(pid, owner, 'finish_home_change', [])
export const cancelHomeChangeIx = (pid, owner, phrase, newHashHex) =>
  ownerIx(pid, owner, 'cancel_home_change', [str(normalisePhrase(phrase)), hex32(newHashHex)])
