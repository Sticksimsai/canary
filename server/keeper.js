// The keeper: a small hot wallet that only collects platform fees and passes them on.
// Every 15 minutes it claims the LaunchLab platform fee vault, sends CANARY_SHARE of it to the
// canary's bounty, and forwards the rest to the admin wallet. It never holds more than one claim.
import fs from 'node:fs';
import path from 'node:path';
import bs58 from 'bs58';
import { Keypair, PublicKey, Transaction, ComputeBudgetProgram, VersionedTransaction } from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction,
} from '@solana/spl-token';
import * as LL from './launchlab.js';

const { USDC_MINT, QUOTE_DECIMALS } = LL;

export function loadKeeper(dataDir) {
  const env = process.env.KEEPER_SECRET;
  if (env) {
    const bytes = env.trim().startsWith('[') ? Uint8Array.from(JSON.parse(env)) : bs58.decode(env.trim());
    return Keypair.fromSecretKey(bytes);
  }
  // Generated once on the server's disk; the key never leaves Render.
  const file = path.join(dataDir, 'keeper.json');
  if (fs.existsSync(file)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, 'utf8'))));
  const kp = Keypair.generate();
  fs.writeFileSync(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

async function sendSigned(connection, tx, keeper) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  let raw;
  if (tx instanceof VersionedTransaction) {
    tx.message.recentBlockhash = blockhash;
    tx.sign([keeper]);
    raw = tx.serialize();
  } else {
    tx.recentBlockhash = blockhash;
    tx.feePayer = keeper.publicKey;
    tx.sign(keeper);
    raw = tx.serialize();
  }
  const sig = await connection.sendRawTransaction(raw, { maxRetries: 5 });
  const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`tx ${sig} failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

const usdcBal = async (connection, ata) => {
  try { return BigInt((await connection.getTokenAccountBalance(ata)).value.amount); } catch { return 0n; }
};

export function startKeeper({ connection, keeper, admin, tripwire, tripwireAta, db, save, isTripped }) {
  const share = Math.min(100, Math.max(0, Number(process.env.CANARY_SHARE ?? 20)));
  const everyMin = Math.max(5, Number(process.env.KEEPER_EVERY_MINUTES ?? 15));
  const minUsdc = Math.max(1, Number(process.env.KEEPER_MIN_USDC ?? 5));
  const keeperAta = getAssociatedTokenAddressSync(USDC_MINT, keeper.publicKey);
  db.keeper ??= { runs: [], fedTotal: 0, forwardedTotal: 0 };

  const status = () => ({
    address: keeper.publicKey.toBase58(), share, everyMinutes: everyMin, minUsdc,
    fedTotal: db.keeper.fedTotal, forwardedTotal: db.keeper.forwardedTotal,
    lastRun: db.keeper.runs.at(-1) || null, lastCheck: db.keeper.lastCheck || null, nextRunAt: db.keeper.nextRunAt || null,
  });

  async function run(reason = 'schedule') {
    if (!admin) return { skipped: 'no admin wallet' };
    // If quantum has arrived, stop moving money: the bounty is already gone.
    if (isTripped()) return { skipped: 'tripped' };
    const p = await LL.readPlatform(connection, admin, true);
    if (!p?.exists) return { skipped: 'no platform yet' };
    if (p.raw.platformClaimFeeWallet.toBase58() !== keeper.publicKey.toBase58()) return { skipped: 'platform fees go to another wallet' };
    const sol = await connection.getBalance(keeper.publicKey);
    if (sol < 3_000_000) return { skipped: 'keeper needs SOL for fees (send it ~0.02 SOL)' };

    const entry = { at: Date.now(), reason };
    // A manual run, and the first run after a restart, sweep even small amounts; scheduled runs wait for the minimum.
    const floor = reason === 'manual' || reason === 'boot' ? 0.1 : minUsdc;
    if ((p.unclaimedUsdc || 0) >= floor) {
      entry.claimTx = await sendSigned(connection, await LL.buildClaimPlatform(connection, { admin: keeper.publicKey, platformId: p.id }), keeper);
    }
    // Pass on everything the keeper holds (this claim plus anything left from a failed run).
    const held = await usdcBal(connection, keeperAta);
    if (held === 0n) { entry.skipped = 'nothing to pass on'; return entry; }
    const toCanary = (held * BigInt(Math.round(share * 100))) / 10000n;
    const toAdmin = held - toCanary;
    const adminAta = getAssociatedTokenAddressSync(USDC_MINT, admin);
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }));
    if (toCanary > 0n) tx.add(
      createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, tripwireAta, tripwire, USDC_MINT),
      createTransferCheckedInstruction(keeperAta, USDC_MINT, tripwireAta, keeper.publicKey, toCanary, QUOTE_DECIMALS),
    );
    if (toAdmin > 0n) tx.add(
      createAssociatedTokenAccountIdempotentInstruction(keeper.publicKey, adminAta, admin, USDC_MINT),
      createTransferCheckedInstruction(keeperAta, USDC_MINT, adminAta, keeper.publicKey, toAdmin, QUOTE_DECIMALS),
    );
    entry.splitTx = await sendSigned(connection, tx, keeper);
    entry.fed = Number(toCanary) / 10 ** QUOTE_DECIMALS;
    entry.forwarded = Number(toAdmin) / 10 ** QUOTE_DECIMALS;
    db.keeper.fedTotal += entry.fed;
    db.keeper.forwardedTotal += entry.forwarded;
    return entry;
  }

  let busy = false;
  async function tick(reason) {
    if (busy) return { skipped: 'already running' };
    busy = true;
    let out;
    try { out = await run(reason); } catch (e) { out = { at: Date.now(), reason, error: e.message }; console.error('keeper', e.message); }
    finally { busy = false; }
    if (out && (out.splitTx || out.error)) { db.keeper.runs = [...db.keeper.runs, out].slice(-50); }
    db.keeper.lastCheck = { at: Date.now(), result: out?.skipped || out?.error || 'fed' };
    db.keeper.nextRunAt = Date.now() + everyMin * 60_000;
    save();
    return out;
  }

  // First run shortly after boot, then on the schedule.
  db.keeper.nextRunAt = Date.now() + 45_000;
  setTimeout(() => tick('boot'), 45_000);
  setInterval(() => tick('schedule'), everyMin * 60_000);
  console.log(`keeper ${keeper.publicKey.toBase58()} · ${share}% to the canary every ${everyMin} min`);
  return { status, tick };
}

export const keeperSecretB58 = (kp) => bs58.encode(kp.secretKey);
