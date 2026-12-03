import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  Connection, Keypair, PublicKey, Transaction, TransactionInstruction, VersionedTransaction, ComputeBudgetProgram, SystemProgram,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import { deriveTripwire, TRIPWIRE_SEED } from './tripwire.js';
import {
  CLUSTER, PROGRAM, USDC_MINT, BASE_DECIMALS, QUOTE_DECIMALS, TOTAL_SUPPLY, CURVE, RAISE_USDC, FEES,
  platformIdFor, poolIdFor, readPools, quote, launchlabSwapIx, v0, ataIdem, platformInfo, usdcLaunchConfig,
  buildLaunch, buildCreatePlatform, buildClaimPlatformFees, unclaimedPlatformUsdc, cpmmConfigId,
} from './launchlab.js';
import { vaultAddress, traderAddress, vaultAta, decodeVault, tradeIx, HOME_CHANGE_DELAY, TRADER_FLOAT_LAMPORTS } from '../shared/vault.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;
const RPC_URL = process.env.RPC_URL || (CLUSTER === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const ADMIN_WALLET = process.env.ADMIN_WALLET ? new PublicKey(process.env.ADMIN_WALLET) : null;
const PLATFORM_ID = ADMIN_WALLET ? platformIdFor(ADMIN_WALLET) : null;
// The keyless vault program. Until it's deployed and set here, trades go straight to the wallet.
const VAULT_PROGRAM = process.env.VAULT_PROGRAM_ID ? new PublicKey(process.env.VAULT_PROGRAM_ID) : null;
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const LIFEBOAT_PREFIX = 'canary-lifeboat:v1:';

fs.mkdirSync(path.join(DATA_DIR, 'media'), { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');
const db = fs.existsSync(DB_FILE)
  ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
  : { coins: {}, tickets: [], pending: {}, tripwire: { tripped: false, seen: {} } };
db.tripwire ??= { tripped: false, seen: {} };
db.tickets ??= [];
db.pending ??= {};
db.coins ??= {};
// Coins from the earlier Meteora build don't trade on LaunchLab; keep them out of the list.
for (const c of Object.values(db.coins)) if (!c.poolId) c.live = false;
const save = () => {
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
};

const connection = new Connection(RPC_URL, 'confirmed');
const TRIPWIRE = deriveTripwire();
const TRIPWIRE_ATA = getAssociatedTokenAddressSync(USDC_MINT, TRIPWIRE.address, true);

const app = express();
app.use(express.json({ limit: '2mb' }));
const upload = multer({ limits: { fileSize: 4 * 1024 * 1024 } });

const pk = (s, name = 'address') => {
  try { return new PublicKey(s); } catch { throw httpErr(400, `Invalid ${name}`); }
};
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(req.path, e);
  res.status(e.status || 500).json({ error: e.message || 'Server error' });
});
const baseUrl = (req) => PUBLIC_URL || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
const raw = (ui, decimals) => {
  const n = Number(ui);
  if (!(n > 0) || !Number.isFinite(n)) throw httpErr(400, 'Enter an amount');
  return BigInt(Math.floor(n * 10 ** decimals));
};
const minAfterSlippage = (bn, bps) => (BigInt(bn.toString()) * BigInt(10_000 - bps)) / 10_000n;
const clampBps = (b, d) => Math.min(Math.max(Number(b) || d, 10), 2000);

async function legacy(tx, feePayer) {
  tx.instructions = [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }), ...tx.instructions];
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
}

// ---------- Tripwire watcher ----------
let bounty = { usdc: 0, updatedAt: 0 };
async function checkTripwire() {
  try {
    const bal = await connection.getTokenAccountBalance(TRIPWIRE_ATA).catch(() => null);
    bounty = { usdc: bal ? Number(bal.value.uiAmount || 0) : 0, updatedAt: Date.now() };
    // Alarm rule: any confirmed transaction signed by the tripwire key means its
    // Ed25519 key was broken. Fee feeds and donations never need its signature.
    for (const addr of [TRIPWIRE.address, TRIPWIRE_ATA]) {
      const sigs = await connection.getSignaturesForAddress(addr, { limit: 25 });
      for (const s of sigs) {
        if (db.tripwire.seen[s.signature] !== undefined || s.err) continue;
        const tx = await connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
        const msg = tx?.transaction?.message;
        const keys = msg ? (msg.staticAccountKeys || msg.accountKeys) : [];
        const nSigners = msg?.header?.numRequiredSignatures ?? 0;
        const signed = keys.slice(0, nSigners).some((k) => k.equals(TRIPWIRE.address));
        db.tripwire.seen[s.signature] = signed;
        if (signed && !db.tripwire.tripped) {
          db.tripwire = { ...db.tripwire, tripped: true, trippedAt: Date.now(), trippedBy: s.signature };
          console.warn('CANARY TRIPPED by', s.signature);
        }
      }
    }
    save();
  } catch (e) { console.error('tripwire check failed', e.message); }
}
checkTripwire();
setInterval(checkTripwire, 30_000);

// ---------- Coin state ----------
let poolCache = { at: 0, pools: {} };
async function pools(force = false) {
  if (!force && Date.now() - poolCache.at < 8_000) return poolCache.pools;
  const ids = Object.values(db.coins).filter((c) => c.live).map((c) => c.poolId);
  try { poolCache = { at: Date.now(), pools: ids.length ? await readPools(connection, ids) : {} }; }
  catch (e) { console.error('pool read failed', e.message); }
  return poolCache.pools;
}
const publicPool = (p) => p ? {
  price: p.price, marketCap: p.marketCap, raised: p.raised, target: p.target, progress: p.progress, migrated: p.migrated,
} : {};
async function coinState(mint, force = false) {
  const coin = db.coins[mint];
  if (!coin?.live) return null;
  return { ...coin, ...publicPool((await pools(force))[coin.poolId]) };
}
async function livePool(mint) {
  const coin = db.coins[mint];
  if (!coin?.live) throw httpErr(404, 'Coin not found');
  const p = (await readPools(connection, [coin.poolId]))[coin.poolId];
  if (!p) throw httpErr(404, 'Pool not found on-chain');
  if (p.migrated) throw httpErr(409, 'This coin graduated to a Raydium pool. Withdraw it home from your vault to trade it there.');
  return { coin, pool: p };
}

// ---------- Public API ----------
app.get('/healthz', (_req, res) => res.send('ok'));

app.get('/api/state', wrap(async (_req, res) => {
  const plat = PLATFORM_ID ? await platformInfo(connection, PLATFORM_ID).catch(() => null) : null;
  res.json({
    cluster: CLUSTER,
    tripwire: TRIPWIRE.address.toBase58(),
    tripwireAta: TRIPWIRE_ATA.toBase58(),
    tripwireSeed: TRIPWIRE_SEED,
    tripwireCounter: TRIPWIRE.counter,
    bountyUsdc: bounty.usdc,
    bountyUpdatedAt: bounty.updatedAt,
    tripped: db.tripwire.tripped,
    trippedAt: db.tripwire.trippedAt || null,
    trippedBy: db.tripwire.trippedBy || null,
    platformId: PLATFORM_ID?.toBase58() || null,
    platformReady: !!plat,
    adminWallet: ADMIN_WALLET?.toBase58() || null,
    usdcMint: USDC_MINT.toBase58(),
    vaultProgram: VAULT_PROGRAM?.toBase58() || null,
    homeChangeDelayHours: HOME_CHANGE_DELAY / 3600,
    curve: { ...CURVE, raiseUsdc: RAISE_USDC, feePct: (FEES.platform + FEES.creator) / 1e4 },
    coins: Object.values(db.coins).filter((c) => c.live).length,
    tickets: db.tickets.length,
  });
}));

app.get('/api/blockhash', wrap(async (_req, res) => {
  res.json({ blockhash: (await connection.getLatestBlockhash('confirmed')).blockhash });
}));

app.get('/api/coins', wrap(async (_req, res) => {
  const live = Object.values(db.coins).filter((c) => c.live).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  const p = await pools();
  res.json(live.map((c) => ({ ...c, ...publicPool(p[c.poolId]) })));
}));

app.get('/api/coins/:mint', wrap(async (req, res) => {
  const c = await coinState(req.params.mint);
  if (!c) throw httpErr(404, 'Coin not found');
  res.json(c);
}));

app.post('/api/upload', upload.single('image'), wrap(async (req, res) => {
  const f = req.file;
  if (!f || !/^image\/(png|jpe?g|gif|webp)$/.test(f.mimetype)) throw httpErr(400, 'Upload a PNG, JPG, GIF or WebP image');
  const ext = f.mimetype.split('/')[1].replace('jpeg', 'jpg');
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(DATA_DIR, 'media', name), f.buffer);
  res.json({ url: `${baseUrl(req)}/media/${name}` });
}));
app.use('/media', express.static(path.join(DATA_DIR, 'media'), { maxAge: '30d', immutable: true }));

app.get('/meta/:mint.json', (req, res) => {
  const c = db.coins[req.params.mint] || db.pending[req.params.mint];
  if (!c) return res.status(404).json({ error: 'not found' });
  res.json({
    name: c.name, symbol: c.symbol, description: c.description, image: c.image,
    external_url: `${baseUrl(req)}/coin/${c.mint}`,
    extensions: { twitter: c.twitter || undefined, website: `${baseUrl(req)}/coin/${c.mint}` },
    properties: { files: [{ uri: c.image, type: 'image/png' }], category: 'image' },
  });
});

// Launch on Raydium LaunchLab: the server makes the mint key and signs for it; the wallet signs as creator and payer.
app.post('/api/launch/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'The canary has tripped. Launches are closed.');
  if (!PLATFORM_ID || !(await platformInfo(connection, PLATFORM_ID))) throw httpErr(503, 'Launches open once the Canary platform is set up.');
  const { creator, name, symbol, description = '', image, twitter = '' } = req.body || {};
  const creatorPk = pk(creator, 'wallet');
  if (!name || name.length > 32) throw httpErr(400, 'Name is required (max 32 characters)');
  if (!symbol || !/^[A-Za-z0-9$]{1,10}$/.test(symbol)) throw httpErr(400, 'Ticker: 1–10 letters or numbers');
  if (!image || !String(image).startsWith(baseUrl(req) + '/media/')) throw httpErr(400, 'Upload an image first');
  if (twitter && !/^https:\/\/(x|twitter)\.com\//.test(twitter)) throw httpErr(400, 'X link must start with https://x.com/');
  const sym = symbol.toUpperCase().replace(/^\$/, '');
  const pair = Keypair.generate();
  const m = pair.publicKey.toBase58();
  db.pending[m] = {
    mint: m, poolId: poolIdFor(m).toBase58(), creator: creatorPk.toBase58(), name: name.trim(), symbol: sym,
    description: String(description).slice(0, 500), image, twitter, createdAt: Date.now(),
  };
  save();
  const built = await buildLaunch(connection, {
    creator: creatorPk, platformId: PLATFORM_ID, name: db.pending[m].name, symbol: sym, uri: `${baseUrl(req)}/meta/${m}.json`, pair,
  });
  res.json(built);
}));

// ---------- Trading ----------
app.post('/api/quote', wrap(async (req, res) => {
  const { mint, side, amount } = req.body || {};
  const { pool } = await livePool(mint);
  const sell = side === 'sell';
  const out = await quote(connection, pool, sell ? 'sell' : 'buy', raw(amount, sell ? BASE_DECIMALS : QUOTE_DECIMALS));
  res.json({ out: Number(out.toString()) / 10 ** (sell ? QUOTE_DECIMALS : BASE_DECIMALS) });
}));

// Direct trade (no vault): tokens go to the wallet. Used until the vault program is deployed.
app.post('/api/swap/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'Circuit breaker is on: trading is paused.');
  const { owner, mint, side, amount, slippageBps } = req.body || {};
  const o = pk(owner, 'wallet');
  const { pool, coin } = await livePool(mint);
  const sell = side === 'sell';
  const amt = raw(amount, sell ? BASE_DECIMALS : QUOTE_DECIMALS);
  const out = await quote(connection, pool, sell ? 'sell' : 'buy', amt);
  const min = minAfterSlippage(out, clampBps(slippageBps, 300));
  const ix = launchlabSwapIx(pool, coin.poolId, sell ? 'sell' : 'buy', o,
    getAssociatedTokenAddressSync(new PublicKey(mint), o), getAssociatedTokenAddressSync(USDC_MINT, o), amt, min);
  const tx = await v0(connection, o, [ataIdem(o, o, mint), ataIdem(o, o, USDC_MINT), ix]);
  res.json({ tx, expectedOut: Number(out.toString()) / 10 ** (sell ? QUOTE_DECIMALS : BASE_DECIMALS) });
}));

// ---------- Vault ----------
function needVault() {
  if (!VAULT_PROGRAM) throw httpErr(503, 'The vault opens soon. Trades go straight to your wallet for now.');
  return VAULT_PROGRAM;
}
async function readVault(owner) {
  const addr = vaultAddress(needVault(), owner);
  const acc = await connection.getAccountInfo(addr);
  const trader = traderAddress(VAULT_PROGRAM, owner).toBase58();
  if (!acc || !acc.owner.equals(VAULT_PROGRAM)) return { address: addr.toBase58(), trader, exists: false };
  return { address: addr.toBase58(), trader, exists: true, ...decodeVault(acc.data) };
}

// The trader PDA keeps a small SOL float so it can pay rent if LaunchLab opens a fee account mid-trade.
async function traderTopUp(owner, trader) {
  const have = await connection.getBalance(trader);
  if (have >= TRADER_FLOAT_LAMPORTS / 2) return [];
  return [SystemProgram.transfer({ fromPubkey: owner, toPubkey: trader, lamports: TRADER_FLOAT_LAMPORTS - have })];
}

app.get('/api/vault/:owner', wrap(async (req, res) => {
  const owner = pk(req.params.owner, 'wallet');
  const v = await readVault(owner);
  if (!v.exists) return res.json(v);
  const accs = await connection.getParsedTokenAccountsByOwner(new PublicKey(v.trader), { programId: TOKEN_PROGRAM_ID });
  const p = await pools();
  const bags = accs.value.map((a) => {
    const info = a.account.data.parsed.info;
    const coin = db.coins[info.mint];
    const amount = Number(info.tokenAmount.uiAmount || 0);
    const pool = coin ? p[coin.poolId] : null;
    return {
      mint: info.mint, amount, name: coin?.name, symbol: coin?.symbol, image: coin?.image,
      price: pool?.price ?? null, valueUsdc: pool ? amount * pool.price : null, migrated: pool?.migrated ?? false,
    };
  }).filter((b) => b.amount > 0 && b.mint !== USDC_MINT.toBase58());
  res.json({ ...v, bags, readyAt: v.pendingHome ? (v.pendingSince + HOME_CHANGE_DELAY) * 1000 : null });
}));

app.post('/api/vault/buy/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'Circuit breaker is on: trading is paused.');
  const pid = needVault();
  const { owner, mint, amount, slippageBps } = req.body || {};
  const o = pk(owner, 'wallet');
  if (!(await readVault(o)).exists) throw httpErr(409, 'Open your vault first.');
  const { pool, coin } = await livePool(mint);
  const amt = raw(amount, QUOTE_DECIMALS);
  const out = await quote(connection, pool, 'buy', amt);
  const min = minAfterSlippage(out, clampBps(slippageBps, 300));
  const trader = traderAddress(pid, o);
  const ll = launchlabSwapIx(pool, coin.poolId, 'buy', trader, vaultAta(trader, mint), vaultAta(trader, USDC_MINT), amt, min);
  const ix = tradeIx(pid, {
    side: 'buy', owner: o, quoteMint: USDC_MINT, baseMint: mint, ownerQuote: getAssociatedTokenAddressSync(USDC_MINT, o),
    amount: amt, minOut: min, launchlabIx: ll,
  });
  const pre = [ataIdem(o, trader, USDC_MINT), ataIdem(o, trader, mint), ...(await traderTopUp(o, trader))];
  const tx = await v0(connection, o, [...pre, ix]);
  res.json({ tx, expectedOut: Number(out.toString()) / 10 ** BASE_DECIMALS });
}));

app.post('/api/vault/sell/build', wrap(async (req, res) => {
  const pid = needVault();
  const { owner, mint, amount, slippageBps } = req.body || {};
  const o = pk(owner, 'wallet');
  const v = await readVault(o);
  if (!v.exists) throw httpErr(409, 'Open your vault first.');
  const { pool, coin } = await livePool(mint);
  const amt = raw(amount, BASE_DECIMALS);
  const out = await quote(connection, pool, 'sell', amt);
  const min = minAfterSlippage(out, clampBps(slippageBps, 500));
  const trader = traderAddress(pid, o);
  const home = new PublicKey(v.home);
  const ll = launchlabSwapIx(pool, coin.poolId, 'sell', trader, vaultAta(trader, mint), vaultAta(trader, USDC_MINT), amt, min);
  const ix = tradeIx(pid, {
    side: 'sell', owner: o, quoteMint: USDC_MINT, baseMint: mint, homeQuote: getAssociatedTokenAddressSync(USDC_MINT, home, true),
    amount: amt, minOut: min, launchlabIx: ll,
  });
  const tx = await v0(connection, o, [ataIdem(o, trader, USDC_MINT), ataIdem(o, home, USDC_MINT), ...(await traderTopUp(o, trader)), ix]);
  res.json({ tx, expectedOut: Number(out.toString()) / 10 ** QUOTE_DECIMALS, home: v.home });
}));

// ---------- Lifeboat ----------
app.post('/api/lifeboat/build', wrap(async (req, res) => {
  const { owner, commitment } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  if (!/^[0-9a-f]{64}$/.test(commitment || '')) throw httpErr(400, 'Bad commitment');
  const tx = new Transaction().add(new TransactionInstruction({
    programId: MEMO_PROGRAM, keys: [{ pubkey: ownerPk, isSigner: true, isWritable: false }],
    data: Buffer.from(LIFEBOAT_PREFIX + commitment, 'utf8'),
  }));
  res.json({ tx: await legacy(tx, ownerPk) });
}));
app.get('/api/lifeboat/:wallet', (req, res) => {
  res.json(db.tickets.filter((t) => t.wallet === req.params.wallet));
});

// Anyone can top up the bounty with USDC.
app.post('/api/bounty/fund/build', wrap(async (req, res) => {
  const { owner, amount } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  const amt = raw(amount, QUOTE_DECIMALS);
  const from = getAssociatedTokenAddressSync(USDC_MINT, ownerPk);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(ownerPk, TRIPWIRE_ATA, TRIPWIRE.address, USDC_MINT),
    createTransferCheckedInstruction(from, USDC_MINT, TRIPWIRE_ATA, ownerPk, amt, QUOTE_DECIMALS),
  );
  res.json({ tx: await legacy(tx, ownerPk) });
}));

// ---------- Submit ----------
function decodeAny(buf) {
  try {
    const t = VersionedTransaction.deserialize(buf);
    const keys = t.message.staticAccountKeys;
    const n = t.message.header.numRequiredSignatures;
    return { signers: keys.slice(0, n).map((k) => k.toBase58()), memo: null, legacy: false, keys };
  } catch {
    const t = Transaction.from(buf);
    const memo = t.instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM));
    return { signers: t.signatures.filter((s) => s.signature).map((s) => s.publicKey.toBase58()), memo, legacy: true };
  }
}

app.post('/api/send', wrap(async (req, res) => {
  const { tx, kind, mint, owner, commitment } = req.body || {};
  if (!tx) throw httpErr(400, 'Missing transaction');
  const buf = Buffer.from(tx, 'base64');
  const sig = await connection.sendRawTransaction(buf, { skipPreflight: false, maxRetries: 3 });
  const latest = await connection.getLatestBlockhash('confirmed');
  const conf = await connection.confirmTransaction({ signature: sig, ...latest }, 'confirmed');
  if (conf.value.err) throw httpErr(400, 'Transaction failed on-chain: ' + JSON.stringify(conf.value.err));
  const d = decodeAny(buf);
  if (kind === 'launch' && db.pending[mint]) {
    if (!d.signers.includes(mint)) throw httpErr(400, 'Mint mismatch');
    db.coins[mint] = { ...db.pending[mint], live: true, launchTx: sig };
    delete db.pending[mint];
    save();
  }
  if (kind === 'lifeboat' && owner && commitment) {
    if (!d.memo || d.memo.data.toString('utf8') !== LIFEBOAT_PREFIX + commitment || !d.signers.includes(owner)) throw httpErr(400, 'Ticket mismatch');
    db.tickets.push({ wallet: owner, commitment, tx: sig, at: Date.now() });
    save();
  }
  poolCache.at = 0;
  res.json({ signature: sig });
}));

// ---------- Admin (platform wallet signs everything; server holds no keys) ----------
function requireAdmin(wallet) {
  if (!ADMIN_WALLET) throw httpErr(503, 'Set ADMIN_WALLET on the server first.');
  if (pk(wallet).toBase58() !== ADMIN_WALLET.toBase58()) throw httpErr(403, 'Not the admin wallet');
  return ADMIN_WALLET;
}
app.post('/api/admin/platform/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  if (await platformInfo(connection, PLATFORM_ID, true)) throw httpErr(409, 'Platform already set up: ' + PLATFORM_ID.toBase58());
  await usdcLaunchConfig(connection);
  const out = await buildCreatePlatform(connection, {
    admin, cpConfigId: await cpmmConfigId(), name: 'Canary', web: baseUrl(req), img: `${baseUrl(req)}/canary.png`,
  });
  res.json(out);
}));
app.post('/api/admin/claim/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  res.json({ tx: await buildClaimPlatformFees(connection, { admin, platformId: PLATFORM_ID }) });
}));
app.get('/api/admin/fees', wrap(async (_req, res) => {
  res.json({ unclaimedPlatformUsdc: PLATFORM_ID ? await unclaimedPlatformUsdc(connection, PLATFORM_ID) : 0 });
}));

// ---------- Frontend ----------
const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist, { index: false, maxAge: '1h' }));
app.get(/^\/(?!api|meta|media).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.listen(PORT, () => console.log(`Canary (${CLUSTER}, LaunchLab ${PROGRAM.toBase58()}) on :${PORT} · tripwire ${TRIPWIRE.address.toBase58()} · vault ${VAULT_PROGRAM?.toBase58() || 'off'}`));
