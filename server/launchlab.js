// Raydium LaunchLab plumbing for Canary: USDC-quoted curves on Canary's own platform config.
import { PublicKey, Keypair, VersionedTransaction, TransactionMessage, ComputeBudgetProgram } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from '@solana/spl-token'
import {
  Raydium, TxVersion, LAUNCHPAD_PROGRAM, DEV_LAUNCHPAD_PROGRAM, LaunchpadPool, LaunchpadConfig, PlatformConfig,
  LaunchpadPoolInitParam, Curve, buyExactInInstruction, sellExactInInstruction,
  getPdaLaunchpadConfigId, getPdaLaunchpadPoolId, getPdaLaunchpadAuth, getPdaPlatformId, getPdaPlatformVault, getPdaCreatorVault,
} from '@raydium-io/raydium-sdk-v2'
import BN from 'bn.js'

export const CLUSTER = process.env.CLUSTER === 'devnet' ? 'devnet' : 'mainnet'
export const PROGRAM = CLUSTER === 'devnet' ? DEV_LAUNCHPAD_PROGRAM : LAUNCHPAD_PROGRAM
export const USDC_MINT = new PublicKey(CLUSTER === 'devnet'
  ? '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'
  : 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
export const BASE_DECIMALS = 6
export const QUOTE_DECIMALS = 6
export const TOTAL_SUPPLY = 1_000_000_000

// One Canary curve: starts near $4K market cap and graduates near $40K.
// A 10x price move on a constant-product curve fixes the share sold at 75.97%, which raises ~$9.6K of USDC.
export const CURVE = { startMc: 4000, gradMc: 40000, sell: 0.7597 }
export const RAISE_USDC = CURVE.gradMc / 4.162
// Fees in millionths: 0.5% to the platform (which feeds the canary bounty), 0.5% to the coin's creator.
// Graduated liquidity is 100% burned: no LP key exists, so there's nothing to crack or rug with.
export const FEES = { platform: 5000, creator: 5000 }

export const PRIORITY = { units: 400000, microLamports: 100000 }

export const platformIdFor = (admin) => getPdaPlatformId(PROGRAM, new PublicKey(admin)).publicKey
export const poolIdFor = (mint) => getPdaLaunchpadPoolId(PROGRAM, new PublicKey(mint), USDC_MINT).publicKey

export async function sdkFor(connection, owner) {
  return Raydium.load({ connection, owner: new PublicKey(owner), cluster: CLUSTER, disableLoadToken: true, disableFeatureCheck: true, blockhashCommitment: 'confirmed' })
}

// LaunchLab keeps one global config per (quote mint, curve type, index). Find the USDC constant-product one.
let cfgCache = null
export async function usdcLaunchConfig(connection) {
  if (cfgCache) return cfgCache
  for (let i = 0; i < 4; i++) {
    const id = getPdaLaunchpadConfigId(PROGRAM, USDC_MINT, 0, i).publicKey
    const acc = await connection.getAccountInfo(id)
    if (acc) { cfgCache = { id, info: LaunchpadConfig.decode(acc.data) }; return cfgCache }
  }
  throw new Error('Raydium has no USDC LaunchLab config on this network')
}

const platformCache = new Map()
export async function platformInfo(connection, platformId, fresh = false) {
  const k = platformId.toBase58()
  if (fresh || !platformCache.has(k)) {
    const a = await connection.getAccountInfo(platformId)
    if (!a) return null
    platformCache.set(k, PlatformConfig.decode(a.data))
  }
  return platformCache.get(k)
}

export async function readPools(connection, poolIds) {
  const out = {}
  for (let i = 0; i < poolIds.length; i += 100) {
    const keys = poolIds.slice(i, i + 100).map((k) => new PublicKey(k))
    const accs = await connection.getMultipleAccountsInfo(keys)
    accs.forEach((a, j) => {
      if (!a) return
      const p = LaunchpadPool.decode(a.data)
      const dA = 10 ** p.mintDecimalsA, dB = 10 ** p.mintDecimalsB
      const vA = (Number(p.virtualA) - Number(p.realA)) / dA, vB = (Number(p.virtualB) + Number(p.realB)) / dB
      const price = vB / vA
      out[keys[j].toBase58()] = {
        raw: p, status: p.status, mint: p.mintA.toBase58(), creator: p.creator.toBase58(), platformId: p.platformId.toBase58(),
        price, marketCap: price * (Number(p.supply) / dA), raised: Number(p.realB) / dB, target: Number(p.totalFundRaisingB) / dB,
        progress: Math.min(1, Number(p.realB) / Number(p.totalFundRaisingB)), migrated: p.status !== 0,
      }
    })
  }
  return out
}

/** Expected output for a curve trade, after every fee. */
export async function quote(connection, pool, side, rawAmount) {
  const p = pool.raw
  const plat = await platformInfo(connection, p.platformId)
  const cfg = await usdcLaunchConfig(connection)
  const args = {
    poolInfo: p, protocolFeeRate: cfg.info.tradeFeeRate, platformFeeRate: plat.feeRate, curveType: cfg.info.curveType,
    shareFeeRate: new BN(0), creatorFeeRate: plat.creatorFeeRate, transferFeeConfigA: undefined, transferFeeConfigB: undefined,
    slot: await connection.getSlot(),
  }
  if (side === 'buy') {
    const r = Curve.buyExactIn({ ...args, amountB: new BN(rawAmount) })
    return r.amountA.amount.sub(r.amountA.fee ?? new BN(0))
  }
  return Curve.sellExactIn({ ...args, amountA: new BN(rawAmount) }).amountB
}

/** LaunchLab's own swap instruction, with `trader` as the payer. Used directly, or wrapped by the vault. */
export function launchlabSwapIx(pool, poolId, side, trader, traderBase, traderQuote, amount, minOut) {
  const p = pool.raw
  const fn = side === 'buy' ? buyExactInInstruction : sellExactInInstruction
  return fn(
    PROGRAM, trader, getPdaLaunchpadAuth(PROGRAM).publicKey, p.configId, p.platformId, new PublicKey(poolId),
    traderBase, traderQuote, p.vaultA, p.vaultB, p.mintA, p.mintB, TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID,
    getPdaPlatformVault(PROGRAM, p.platformId, p.mintB).publicKey, getPdaCreatorVault(PROGRAM, p.creator, p.mintB).publicKey,
    new BN(amount), new BN(minOut), new BN(0),
  )
}

export async function v0(connection, payer, ixs, signers = [], lookupTables = []) {
  const { blockhash } = await connection.getLatestBlockhash('confirmed')
  const msg = new TransactionMessage({
    payerKey: new PublicKey(payer), recentBlockhash: blockhash,
    instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units: PRIORITY.units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY.microLamports }), ...ixs],
  }).compileToV0Message(lookupTables)
  const tx = new VersionedTransaction(msg)
  if (signers.length) tx.sign(signers)
  return Buffer.from(tx.serialize()).toString('base64')
}
export const toB64 = (tx) => Buffer.from(tx.serialize()).toString('base64')

export const ataIdem = (payer, owner, mint) => createAssociatedTokenAccountIdempotentInstruction(
  new PublicKey(payer), getAssociatedTokenAddressSync(new PublicKey(mint), new PublicKey(owner), true), new PublicKey(owner), new PublicKey(mint))

export async function buildLaunch(connection, { creator, platformId, name, symbol, uri, pair = Keypair.generate() }) {
  const r = await sdkFor(connection, creator)
  const cfg = await usdcLaunchConfig(connection)
  const plat = await platformInfo(connection, platformId)
  if (!plat) throw new Error('The Canary platform is not set up yet')
  let raise = new BN(Math.round(RAISE_USDC * 10 ** QUOTE_DECIMALS))
  if (cfg.info.minFundRaisingB && raise.lt(cfg.info.minFundRaisingB)) raise = cfg.info.minFundRaisingB
  const { transactions, extInfo } = await r.launchpad.createLaunchpad({
    programId: PROGRAM, mintA: pair.publicKey, decimals: BASE_DECIMALS, name, symbol, uri, migrateType: 'cpmm',
    configId: cfg.id, configInfo: cfg.info, mintBDecimals: QUOTE_DECIMALS, mintBProgram: TOKEN_PROGRAM_ID, skipCheckMintB: true,
    platformId, platformFeeRate: plat.feeRate, txVersion: TxVersion.V0, slippage: new BN(500), buyAmount: new BN(0),
    supply: LaunchpadPoolInitParam.supply, totalSellA: new BN(Math.round(CURVE.sell * 1e9)).mul(new BN(10 ** BASE_DECIMALS)),
    totalFundRaisingB: raise, totalLockedAmount: new BN(0), cliffPeriod: new BN(0), unlockPeriod: new BN(0),
    createOnly: true, extraSigners: [pair], computeBudgetConfig: { units: 600000, microLamports: PRIORITY.microLamports },
  })
  return { tx: toB64(transactions[0]), mint: pair.publicKey.toBase58(), poolId: extInfo.address.poolId.toBase58() }
}

export async function buildCreatePlatform(connection, { admin, cpConfigId, name, web, img }) {
  const r = await sdkFor(connection, admin)
  const w = new PublicKey(admin)
  const { transaction, extInfo } = await r.launchpad.createPlatformConfig({
    programId: PROGRAM, platformAdmin: w, platformClaimFeeWallet: w, platformLockNftWallet: w, platformVestingWallet: w,
    cpConfigId: new PublicKey(cpConfigId), transferFeeExtensionAuth: w,
    migrateCpLockNftScale: { platformScale: new BN(0), creatorScale: new BN(0), burnScale: new BN(1_000_000) },
    creatorFeeRate: new BN(FEES.creator), feeRate: new BN(FEES.platform), name, web, img, txVersion: TxVersion.V0,
  })
  return { tx: toB64(transaction), platformId: extInfo.platformId.toBase58() }
}

export async function buildClaimPlatformFees(connection, { admin, platformId }) {
  const r = await sdkFor(connection, admin)
  const { transaction } = await r.launchpad.claimVaultPlatformFee({
    programId: PROGRAM, platformId, mintB: USDC_MINT, mintBProgram: TOKEN_PROGRAM_ID, txVersion: TxVersion.V0,
  })
  return toB64(transaction)
}

export async function unclaimedPlatformUsdc(connection, platformId) {
  try {
    const b = await connection.getTokenAccountBalance(getPdaPlatformVault(PROGRAM, platformId, USDC_MINT).publicKey)
    return Number(b.value.uiAmount || 0)
  } catch { return 0 }
}

export async function cpmmConfigId() {
  const host = CLUSTER === 'devnet' ? 'https://api-v3-devnet.raydium.io' : 'https://api-v3.raydium.io'
  const r = await fetch(`${host}/main/cpmm-config`)
  const j = await r.json()
  const list = (j.data || []).sort((a, b) => a.index - b.index)
  if (!list.length) throw new Error('Could not load Raydium CPMM configs')
  return list[0].id
}
