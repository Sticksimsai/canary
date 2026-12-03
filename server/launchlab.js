// Raydium LaunchLab for Qanary: USDC-quoted curves, built server-side, signed in the user's wallet.
import { PublicKey, Keypair } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import BN from 'bn.js';
import {
  Raydium, TxVersion, LAUNCHPAD_PROGRAM, LaunchpadConfig, PlatformConfig, LaunchpadPool, LaunchpadPoolInitParam,
  getPdaLaunchpadConfigId, getPdaPlatformId, getPdaPlatformVault, getPdaCreatorVault,
} from '@raydium-io/raydium-sdk-v2';

export const PROGRAM = LAUNCHPAD_PROGRAM;
export const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
export const QUOTE_DECIMALS = 6;
export const BASE_DECIMALS = 6;

// One Qanary curve: starts near a $4K market cap and graduates near $40K, priced in USDC.
// A 10x price move on a constant-product curve sells 75.97% of supply and raises gradMc / 4.162.
export const CURVE = { startMc: 4000, gradMc: 40000, sell: 0.7597 };
export const RAISE_USDC = Math.round(CURVE.gradMc / 4.162);
// Fees in parts per million: platform 0.75%, creator 0.5% (Raydium adds its own trade fee from the global config).
export const FEES = { platform: 7500, creator: 5000 };
// Graduated LP: 10% kept by the platform as a locked fee position, 90% burned. Nobody can pull liquidity.
export const LP_SCALE = { platformScale: 100000, creatorScale: 0, burnScale: 900000 };
const PRIORITY = { units: 400000, microLamports: 150000 };

const str = (v) => typeof v === 'string' ? v.replace(/\0+$/, '') : Buffer.from(v || []).toString('utf8').replace(/\0+$/, '');
export const platformIdFor = (admin) => getPdaPlatformId(PROGRAM, admin).publicKey;
export const usdcConfigId = (index = 0) => getPdaLaunchpadConfigId(PROGRAM, USDC_MINT, 0, index).publicKey;

const sdkCache = new Map();
export async function sdkFor(connection, owner) {
  const k = owner.toBase58();
  const hit = sdkCache.get(k);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.r;
  const r = await Raydium.load({
    connection, owner, cluster: 'mainnet', disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: 'confirmed',
  });
  // createLaunchpad may look up Raydium's curve presets over HTTP; we pass ours explicitly
  const orig = r.api.fetchLaunchConfigs.bind(r.api);
  r.api.fetchLaunchConfigs = async () => { try { return await orig(); } catch { return []; } };
  sdkCache.set(k, { at: Date.now(), r });
  return r;
}

export async function findUsdcConfig(connection) {
  for (let index = 0; index < 4; index++) {
    const id = usdcConfigId(index);
    const acc = await connection.getAccountInfo(id);
    if (acc) return { id, index, info: LaunchpadConfig.decode(acc.data) };
  }
  return null;
}

let platformCache = null;
export async function readPlatform(connection, admin, fresh = false) {
  if (!admin) return null;
  if (!fresh && platformCache && Date.now() - platformCache.at < 120_000) return platformCache.v;
  const id = platformIdFor(admin);
  const acc = await connection.getAccountInfo(id);
  let v = { id: id.toBase58(), exists: !!acc };
  if (acc) {
    const p = PlatformConfig.decode(acc.data);
    v = { ...v, name: str(p.name), feeRate: p.feeRate.toNumber(), creatorFeeRate: p.creatorFeeRate.toNumber(), cpConfigId: p.cpConfigId.toBase58(), claimWallet: p.platformClaimFeeWallet.toBase58(), raw: p };
    try {
      const b = await connection.getTokenAccountBalance(getPdaPlatformVault(PROGRAM, id, USDC_MINT).publicKey);
      v.unclaimedUsdc = Number(b.value.uiAmount || 0);
    } catch { v.unclaimedUsdc = 0; }
  }
  platformCache = { at: Date.now(), v };
  return v;
}

export async function readPool(connection, poolId) {
  const a = await connection.getAccountInfo(new PublicKey(poolId));
  if (!a) return null;
  const p = LaunchpadPool.decode(a.data);
  const dA = 10 ** p.mintDecimalsA, dB = 10 ** p.mintDecimalsB;
  const vA = (Number(p.virtualA) - Number(p.realA)) / dA, vB = (Number(p.virtualB) + Number(p.realB)) / dB;
  const price = vB / vA, supply = Number(p.supply) / dA;
  const raised = Number(p.realB) / dB, target = Number(p.totalFundRaisingB) / dB;
  return {
    status: p.status, mint: p.mintA.toBase58(), mintB: p.mintB.toBase58(), creator: p.creator.toBase58(), platformId: p.platformId.toBase58(),
    price, marketCap: price * supply, supply, raised, target, progress: Math.min(1, raised / target), migrated: p.status !== 0, vaultA: p.vaultA.toBase58(),
  };
}

export async function buildLaunch(connection, { creator, platformId, platformFeeRate, name, symbol, uri, pair, devBuyRaw = 0 }) {
  const r = await sdkFor(connection, creator);
  const cfg = await findUsdcConfig(connection);
  if (!cfg) throw new Error('Raydium has no USDC LaunchLab config');
  let raise = new BN(RAISE_USDC).mul(new BN(10 ** QUOTE_DECIMALS));
  if (cfg.info.minFundRaisingB && raise.lt(cfg.info.minFundRaisingB)) raise = cfg.info.minFundRaisingB;
  const { transactions, extInfo } = await r.launchpad.createLaunchpad({
    programId: PROGRAM, mintA: pair.publicKey, decimals: BASE_DECIMALS, name, symbol, uri, migrateType: 'cpmm',
    configId: cfg.id, configInfo: cfg.info, mintBDecimals: QUOTE_DECIMALS, mintBProgram: TOKEN_PROGRAM_ID, skipCheckMintB: true,
    platformId: new PublicKey(platformId), platformFeeRate, txVersion: TxVersion.V0, slippage: new BN(500), buyAmount: new BN(devBuyRaw),
    supply: LaunchpadPoolInitParam.supply, totalSellA: new BN(Math.round(CURVE.sell * 1e9)).mul(new BN(10 ** BASE_DECIMALS)),
    totalFundRaisingB: raise, totalLockedAmount: new BN(0), cliffPeriod: new BN(0), unlockPeriod: new BN(0),
    createOnly: !(devBuyRaw > 0), extraSigners: [pair], computeBudgetConfig: { units: 600000, microLamports: 150000 },
  });
  // The mint keypair signs only the transaction that creates the mint (a dev buy may land in a second one).
  const mintKey = pair.publicKey.toBase58();
  for (const tx of transactions) {
    const signers = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures).map((k) => k.toBase58());
    if (signers.includes(mintKey)) tx.sign([pair]);
  }
  return { transactions, mint: pair.publicKey.toBase58(), poolId: extInfo.address.poolId.toBase58() };
}

export async function buildTrade(connection, { owner, mint, poolId, side, amountRaw, slippageBps, platformFeeRate }) {
  const r = await sdkFor(connection, owner);
  const poolInfo = await r.launchpad.getRpcPoolInfo({ poolId: new PublicKey(poolId) });
  if (poolInfo.status !== 0) throw Object.assign(new Error('This coin graduated. Trade it on Raydium or Jupiter.'), { status: 409 });
  const common = {
    programId: PROGRAM, mintA: new PublicKey(mint), mintAProgram: TOKEN_PROGRAM_ID, mintB: poolInfo.mintB, mintBProgram: TOKEN_PROGRAM_ID,
    poolInfo, configInfo: poolInfo.configInfo, platformFeeRate, txVersion: TxVersion.V0, slippage: new BN(slippageBps),
    skipCheckMintA: true, skipCheckMintB: true, computeBudgetConfig: PRIORITY,
  };
  const { transaction } = side === 'sell'
    ? await r.launchpad.sellToken({ ...common, sellAmount: new BN(amountRaw) })
    : await r.launchpad.buyToken({ ...common, buyAmount: new BN(amountRaw) });
  return transaction;
}

export async function buildCreatePlatform(connection, { admin, claimWallet, cpConfigId, web, img }) {
  const r = await sdkFor(connection, admin);
  const { transaction, extInfo } = await r.launchpad.createPlatformConfig({
    programId: PROGRAM, platformAdmin: admin, platformClaimFeeWallet: claimWallet || admin, platformLockNftWallet: admin,
    platformVestingWallet: admin, cpConfigId: new PublicKey(cpConfigId), transferFeeExtensionAuth: admin,
    migrateCpLockNftScale: { platformScale: new BN(LP_SCALE.platformScale), creatorScale: new BN(LP_SCALE.creatorScale), burnScale: new BN(LP_SCALE.burnScale) },
    creatorFeeRate: new BN(FEES.creator), feeRate: new BN(FEES.platform), name: 'Qpad', web, img, txVersion: TxVersion.V0,
  });
  return { transaction, platformId: extInfo.platformId.toBase58() };
}

// Point platform fees at a new wallet (used to hand them to the keeper on an existing platform).
export async function buildSetClaimWallet(connection, { admin, platformId, wallet }) {
  const r = await sdkFor(connection, admin);
  const { transaction } = await r.launchpad.updatePlatformConfig({
    programId: PROGRAM, platformAdmin: admin, platformId: new PublicKey(platformId),
    updateInfo: { type: 'updateClaimFeeWallet', value: wallet }, txVersion: TxVersion.V0,
  });
  return transaction;
}

// Rename the platform on-chain (name, website, image). One small transaction per field.
export async function buildRebrand(connection, { admin, platformId, name, web, img }) {
  const r = await sdkFor(connection, admin);
  const out = [];
  for (const [type, value] of [['updateName', name], ['updateWeb', web], ['updateImg', img]]) {
    const { transaction } = await r.launchpad.updatePlatformConfig({
      programId: PROGRAM, platformAdmin: admin, platformId: new PublicKey(platformId),
      updateInfo: { type, value }, txVersion: TxVersion.V0,
    });
    out.push(transaction);
  }
  return out;
}

export async function buildClaimPlatform(connection, { admin, platformId }) {
  const r = await sdkFor(connection, admin);
  const { transaction } = await r.launchpad.claimVaultPlatformFee({
    programId: PROGRAM, platformId: new PublicKey(platformId), mintB: USDC_MINT, claimFeeWallet: admin, txVersion: TxVersion.V0,
  });
  return transaction;
}

export async function creatorFeesOwed(connection, creator) {
  try {
    const b = await connection.getTokenAccountBalance(getPdaCreatorVault(PROGRAM, creator, USDC_MINT).publicKey);
    return Number(b.value.uiAmount || 0);
  } catch { return 0; }
}
export async function buildClaimCreator(connection, { creator }) {
  const r = await sdkFor(connection, creator);
  const { transaction } = await r.launchpad.claimCreatorFee({ programId: PROGRAM, mintB: USDC_MINT, txVersion: TxVersion.V0 });
  return transaction;
}

export async function cpmmConfigs() {
  const r = await fetch('https://api-v3.raydium.io/main/cpmm-config', { headers: { accept: 'application/json' } });
  const j = await r.json();
  return (j.data || []).map((c) => ({ id: c.id, index: c.index, tradeFeeRate: c.tradeFeeRate }));
}

// ---------- trades, candles, holders (Raydium's launch history API, falling back to RPC) ----------
const HIST = 'https://launch-history-v1.raydium.io';
async function getJson(u, ms = 8000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(u, { signal: ac.signal, headers: { accept: 'application/json' } }); if (!r.ok) throw new Error(String(r.status)); return await r.json(); }
  finally { clearTimeout(t); }
}
export async function apiTrades(poolId) {
  try {
    const j = await getJson(`${HIST}/trade?poolId=${poolId}&limit=100`);
    const rows = j?.data?.rows;
    if (!Array.isArray(rows)) return null;
    return rows.map((r) => ({ t: r.blockTime * 1000, side: r.side === 'buy' ? 'buy' : 'sell', usdc: Number(r.amountB), tokens: Number(r.amountA), owner: r.owner, sig: r.txid }));
  } catch { return null; }
}
export async function apiCandles(poolId, interval = '1m') {
  try {
    const j = await getJson(`${HIST}/kline?poolId=${poolId}&interval=${interval}&limit=300`);
    const rows = j?.data?.rows;
    if (!Array.isArray(rows)) return null;
    return rows.map((r) => ({ t: r.t * (r.t < 1e12 ? 1000 : 1), o: Number(r.o ?? r.c), h: Number(r.h ?? r.c), l: Number(r.l ?? r.c), c: Number(r.c) }));
  } catch { return null; }
}
// Trades read straight from the chain: every transaction that touched the pool, turned into a buy or a sell.
// `until` is the newest signature already stored, so each call only fetches what is new.
// Transactions are fetched one at a time (a few in parallel): batch requests are refused by some RPC plans.
export async function rpcTrades(connection, poolId, mint, { until, limit = 200, vaultA } = {}) {
  const sigs = await connection.getSignaturesForAddress(new PublicKey(poolId), { limit, ...(until ? { until } : {}) });
  const ok = sigs.filter((s) => !s.err);
  const usdc = USDC_MINT.toBase58(), out = [];
  let complete = true;
  for (let i = 0; i < ok.length; i += 5) {
    const txs = await Promise.all(ok.slice(i, i + 5).map((s) =>
      connection.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).catch(() => null)));
    txs.forEach((tx, k) => {
      const sig = ok[i + k];
      if (!tx?.meta) { complete = false; return; }
      const keys = tx.transaction.message.accountKeys.map((a) => (a.pubkey || a).toBase58());
      const owner = keys[0];
      const pre = tx.meta.preTokenBalances || [], post = tx.meta.postTokenBalances || [];
      const amt = (b) => Number(b?.uiTokenAmount?.uiAmountString ?? b?.uiTokenAmount?.uiAmount ?? 0);
      const byOwner = (list, m) => amt(list.find((b) => b.mint === m && b.owner === owner));
      let dTok = byOwner(post, mint) - byOwner(pre, mint);
      let dUsd = byOwner(post, usdc) - byOwner(pre, usdc);
      // Fallback: the trader's own balance did not move (a relayer paid the fee), so read the pool's vault instead.
      const vIdx = vaultA ? keys.indexOf(vaultA) : -1;
      const vPre = pre.find((b) => b.accountIndex === vIdx), vPost = post.find((b) => b.accountIndex === vIdx);
      if (!dTok && vPre && vPost) dTok = -(amt(vPost) - amt(vPre));
      if (!dTok) return;
      if (!dUsd) {
        // largest USDC movement in the transaction that is not the trader's: the pool's side of the trade
        const idx = new Set([...pre, ...post].filter((b) => b.mint === usdc).map((b) => b.accountIndex));
        for (const j of idx) { const d = amt(post.find((b) => b.accountIndex === j && b.mint === usdc)) - amt(pre.find((b) => b.accountIndex === j && b.mint === usdc)); if (Math.abs(d) > Math.abs(dUsd)) dUsd = d; }
      }
      out.push({ t: (tx.blockTime || sig.blockTime || 0) * 1000, side: dTok > 0 ? 'buy' : 'sell', usdc: Math.abs(dUsd), tokens: Math.abs(dTok), owner, sig: sig.signature });
    });
  }
  return { trades: out.sort((x, y) => y.t - x.t), newest: sigs[0]?.signature || null, complete };
}
export async function topHolders(connection, mint, supply, exclude = []) {
  const r = await connection.getTokenLargestAccounts(new PublicKey(mint));
  const rows = r.value.filter((a) => !exclude.includes(a.address.toBase58())).slice(0, 12);
  const infos = await connection.getMultipleParsedAccounts(rows.map((a) => a.address));
  return rows.map((a, i) => ({
    owner: infos.value[i]?.data?.parsed?.info?.owner || a.address.toBase58(),
    pct: +(Number(a.uiAmount || 0) / supply * 100).toFixed(2),
  })).filter((h) => h.pct > 0);
}
