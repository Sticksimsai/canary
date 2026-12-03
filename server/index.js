import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  Connection, Keypair, PublicKey, Transaction, TransactionInstruction, ComputeBudgetProgram, VersionedTransaction, SystemProgram,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction,
  createCloseAccountInstruction, TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import { deriveTripwire, TRIPWIRE_SEED } from './tripwire.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import * as LL from './launchlab.js';
import { loadKeeper, startKeeper } from './keeper.js';
import { startIndexer } from './indexer.js';

const { USDC_MINT, QUOTE_DECIMALS, BASE_DECIMALS } = LL;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;
const RPC_URL = process.env.RPC_URL || 'https://api.mainnet-beta.solana.com';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_URL = (process.env.PUBLIC_URL || (process.env.RENDER ? 'https://qpad.now' : '')).replace(/\/$/, '');
// Set LAUNCHES_PAUSED=1 to stop new launches from this site. Trading and everything else keep working.
const LAUNCHES_PAUSED = /^(1|true|yes)$/i.test(process.env.LAUNCHES_PAUSED || '');
const PUBLIC_HOST = PUBLIC_URL ? new URL(PUBLIC_URL).host : '';
// Stored image links may carry an older domain: always hand them out on the current one.
const onSite = (u) => (PUBLIC_URL && typeof u === 'string' ? u.replace(/^https?:\/\/[^/]+(?=\/media\/)/, PUBLIC_URL) : u);
const ADMIN_WALLET = process.env.ADMIN_WALLET ? new PublicKey(process.env.ADMIN_WALLET) : null;
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const LIFEBOAT_PREFIX = 'canary-lifeboat:v1:';

fs.mkdirSync(path.join(DATA_DIR, 'media'), { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');
const db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) : {};
db.coins ??= {}; db.tickets ??= []; db.pending ??= {}; db.tripwire ??= { tripped: false, seen: {} };
// One-time site reset: every coin listed before this point is archived (off the site, never re-indexed).
// Their metadata files keep being served, because the tokens' on-chain metadata points here.
db.archived ??= {};
const RESET_ID = '2026-12-03-qpad';
if (db.resetId !== RESET_ID) {
  Object.assign(db.archived, db.coins);
  db.coins = {}; db.resetId = RESET_ID;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db));
}
const save = () => { fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DB_FILE + '.tmp', DB_FILE); };

// Coins launched while the site was on an older domain: move their stored image links to the current one.
{
  let moved = 0;
  for (const set of [db.coins, db.pending, db.archived]) for (const c of Object.values(set || {})) {
    const fixed = onSite(c.image);
    if (fixed !== c.image) { c.image = fixed; moved++; }
  }
  if (moved) save();
}

// Coins taken off the launches list and token dashboard. Their own page, chart and metadata keep
// working, because the coin's on-chain website link points at that page.
const HIDDEN_MINTS = ['GkAUdpCvEVXh2kitzJas9tWUYmbEfsPuYRkVMfwJeYVW']; // QCAT
{
  let changed = false;
  for (const m of HIDDEN_MINTS) if (db.coins[m] && !db.coins[m].hidden) { db.coins[m].hidden = true; changed = true; }
  if (changed) save();
}

// A new admin wallet means a new LaunchLab platform: coins from the old platform leave the listings
// (their metadata keeps being served) and the keeper's cycle history starts again.
const PREV_ADMIN = db.adminWallet || 'E3NFYwC2hnTmXTQsktCrMJDPeoJtWF7CXXjcYimpzNSJ'; // the first platform's admin
if (ADMIN_WALLET && db.adminWallet !== ADMIN_WALLET.toBase58()) {
  if (PREV_ADMIN !== ADMIN_WALLET.toBase58()) {
    Object.assign(db.archived, db.coins); db.coins = {};
    db.retiredPlatforms = [...(db.retiredPlatforms || []), { admin: PREV_ADMIN, at: Date.now() }];
    if (db.keeper) db.keeper.runs = [];
  }
  db.adminWallet = ADMIN_WALLET.toBase58();
  fs.mkdirSync(DATA_DIR, { recursive: true }); save();
}

const connection = new Connection(RPC_URL, 'confirmed');
const TRIPWIRE = deriveTripwire();
const TRIPWIRE_ATA = getAssociatedTokenAddressSync(USDC_MINT, TRIPWIRE.address, true);
// A new seed means a new Qubit wallet: start its watch state and its fed-from-fees total from zero.
if (db.tripwireSeed !== TRIPWIRE_SEED) {
  if (db.tripwireSeed || db.keeper) db.retiredQubits = [...(db.retiredQubits || []), { seed: db.tripwireSeed || 'CANARY/TRIPWIRE/v1/', fedTotal: db.keeper?.fedTotal || 0, at: Date.now() }];
  db.tripwire = { tripped: false, seen: {} };
  if (db.keeper) db.keeper.fedTotal = 0;
  db.tripwireSeed = TRIPWIRE_SEED;
  fs.mkdirSync(DATA_DIR, { recursive: true }); save();
}

const app = express();
app.use(express.json({ limit: '2mb' }));
// Old domains (qanary.fun) forward people to the current one. API, metadata and media stay served
// everywhere, because coins already launched have their on-chain metadata link on the old domain.
app.use((req, res, next) => {
  const host = (req.get('host') || '').toLowerCase();
  if (!PUBLIC_HOST || req.method !== 'GET' || host === PUBLIC_HOST || host === 'www.' + PUBLIC_HOST) return next();
  if (/^\/(api|meta|media)(\/|$)/.test(req.path) || !/\./.test(host) || host.endsWith('.onrender.com') || host.startsWith('localhost') || /^[\d.:]+$/.test(host)) return next();
  res.redirect(301, PUBLIC_URL + req.originalUrl);
});
const upload = multer({ limits: { fileSize: 4 * 1024 * 1024 } });

// Accept x.com / twitter.com links with or without https://, profile or post.
function normX(v) {
  let u = String(v || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u.replace(/^\/+/, '');
  let url; try { url = new URL(u); } catch { throw httpErr(400, 'That X link doesn\'t look right'); }
  const host = url.hostname.replace(/^(www|mobile)\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') throw httpErr(400, 'X link must be an x.com link');
  return 'https://x.com' + url.pathname.replace(/\/+$/, '');
}
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
const pk = (s, name = 'address') => { try { return new PublicKey(s); } catch { throw httpErr(400, `Invalid ${name}`); } };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(req.path, e?.message || e);
  res.status(e.status || 500).json({ error: e.message || 'Server error' });
});
const baseUrl = (req) => PUBLIC_URL || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
const b64 = (tx) => Buffer.from(tx.serialize()).toString('base64');

async function finalizeLegacy(tx, feePayer) {
  tx.instructions = [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }), ...tx.instructions];
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  tx.feePayer = feePayer; tx.recentBlockhash = blockhash;
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
}

async function platform(fresh = false) {
  const p = await LL.readPlatform(connection, ADMIN_WALLET, fresh);
  return p && p.exists ? p : null;
}

// ---------- tripwire watcher ----------
let bounty = { usdc: 0, updatedAt: 0 };
async function checkTripwire() {
  try {
    const bal = await connection.getTokenAccountBalance(TRIPWIRE_ATA).catch(() => null);
    bounty = { usdc: bal ? Number(bal.value.uiAmount || 0) : 0, updatedAt: Date.now() };
    // Any confirmed transaction signed by the tripwire key means its Ed25519 key was broken.
    for (const addr of [TRIPWIRE.address, TRIPWIRE_ATA]) {
      const sigs = await connection.getSignaturesForAddress(addr, { limit: 25 });
      for (const s of sigs) {
        if (db.tripwire.seen[s.signature] !== undefined || s.err) continue;
        const tx = await connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 });
        const msg = tx?.transaction?.message;
        const keys = msg ? (msg.staticAccountKeys || msg.accountKeys) : [];
        const n = msg?.header?.numRequiredSignatures ?? 0;
        const signed = keys.slice(0, n).some((k) => k.equals(TRIPWIRE.address));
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

// ---------- coin state ----------
const poolCache = new Map();
async function coinState(mint) {
  const coin = db.coins[mint];
  if (!coin) return null;
  const hit = poolCache.get(mint);
  if (hit && Date.now() - hit.at < 10_000) return { ...coin, ...hit.state };
  let state = {};
  try { state = (await LL.readPool(connection, coin.pool)) || {}; } catch (e) { state = { stateError: e.message }; }
  const { creator, ...rest } = state;
  poolCache.set(mint, { at: Date.now(), state: rest });
  return { ...coin, ...rest };
}

// ---------- public API ----------
app.get('/healthz', (_req, res) => res.send('ok'));

app.get('/api/state', wrap(async (_req, res) => {
  const p = await platform().catch(() => null);
  res.json({
    tripwire: TRIPWIRE.address.toBase58(), tripwireAta: TRIPWIRE_ATA.toBase58(), tripwireSeed: TRIPWIRE_SEED, tripwireCounter: TRIPWIRE.counter,
    bountyUsdc: bounty.usdc, bountyUpdatedAt: bounty.updatedAt,
    tripped: db.tripwire.tripped, trippedAt: db.tripwire.trippedAt || null, trippedBy: db.tripwire.trippedBy || null,
    configKey: p ? p.id : null, platformId: p ? p.id : null, adminWallet: ADMIN_WALLET?.toBase58() || null,
    launchesPaused: LAUNCHES_PAUSED,
    usdcMint: USDC_MINT.toBase58(), coins: Object.values(db.coins).filter((c) => c.live && !c.hidden).length, tickets: db.tickets.length,
  });
}));

app.get('/api/coins', wrap(async (_req, res) => {
  const live = Object.values(db.coins).filter((c) => c.live && !c.hidden).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  res.json(await Promise.all(live.map((c) => coinState(c.mint))));
}));
app.get('/api/coins/:mint', wrap(async (req, res) => {
  const c = await coinState(req.params.mint);
  if (!c || !c.live) throw httpErr(404, 'Coin not found');
  res.json(c);
}));

// chart, trades and holders for the coin page
const actCache = new Map();
// Trade history kept on disk per coin, topped up from the chain. Charts are drawn from this
// whenever Raydium's history service has nothing for a pool.
db.trades ??= {};
async function chainTrades(coin, pool) {
  const st = (db.trades[coin.mint] ??= { list: [], newest: null });
  try {
    const r = await LL.rpcTrades(connection, coin.pool, coin.mint, { until: st.newest || undefined, vaultA: pool?.vaultA });
    if (r.trades.length) {
      const seen = new Set(st.list.map((t) => t.sig));
      st.list = [...r.trades.filter((t) => !seen.has(t.sig)), ...st.list].sort((a, b) => b.t - a.t).slice(0, 2000);
    }
    // only move the bookmark when every new transaction was read, so a failed fetch is retried next time
    if (r.complete && r.newest && r.newest !== st.newest) st.newest = r.newest;
    if (r.trades.length || r.newest) save();
  } catch (e) { console.error('trade history', coin.mint, e.message); }
  return st.list;
}
app.get('/api/coins/:mint/activity', wrap(async (req, res) => {
  const coin = db.coins[req.params.mint];
  if (!coin?.live) throw httpErr(404, 'Coin not found');
  const hit = actCache.get(coin.mint);
  if (hit && Date.now() - hit.at < 12_000) return res.json(hit.v);
  const [api, candles, pool] = await Promise.all([LL.apiTrades(coin.pool), LL.apiCandles(coin.pool), LL.readPool(connection, coin.pool).catch(() => null)]);
  const trades = api && api.length ? api : await chainTrades(coin, pool);
  let holders = [];
  if (pool) holders = await LL.topHolders(connection, coin.mint, pool.supply, [pool.vaultA]).catch(() => []);
  const v = { trades: trades.slice(0, 500), candles: candles || [], holders, source: api && api.length ? 'raydium' : 'rpc' };
  actCache.set(coin.mint, { at: Date.now(), v });
  res.json(v);
}));

app.post('/api/upload', upload.single('image'), wrap(async (req, res) => {
  const f = req.file;
  if (!f || !/^image\/(png|jpe?g|gif|webp)$/.test(f.mimetype)) throw httpErr(400, 'Upload a PNG, JPG, GIF or WebP image');
  const name = crypto.randomBytes(12).toString('hex') + '.' + f.mimetype.split('/')[1].replace('jpeg', 'jpg');
  fs.writeFileSync(path.join(DATA_DIR, 'media', name), f.buffer);
  res.json({ url: `${baseUrl(req)}/media/${name}` });
}));
app.use('/media', (_req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });
app.use('/media', express.static(path.join(DATA_DIR, 'media'), { maxAge: '30d', immutable: true }));

app.get('/meta/:mint.json', (req, res) => {
  const c = db.coins[req.params.mint] || db.pending[req.params.mint] || db.archived[req.params.mint];
  if (!c) return res.status(404).json({ error: 'not found' });
  // Read by wallets, explorers and trading terminals. The X link is given in both places they look for it:
  // top-level "twitter" (the pump.fun / Raydium layout) and "extensions" (the older Solana token layout).
  const site = `${baseUrl(req)}/coin/${c.mint}`;
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=60' });
  res.json({
    name: c.name, symbol: c.symbol, description: c.description || '', image: onSite(c.image), showName: true,
    createdOn: `${baseUrl(req)}`, website: site, external_url: site,
    ...(c.twitter ? { twitter: c.twitter } : {}),
    extensions: { website: site, ...(c.twitter ? { twitter: c.twitter } : {}) },
  });
});

app.post('/api/launch/build', wrap(async (req, res) => {
  if (LAUNCHES_PAUSED) throw httpErr(503, 'Launches are paused for now. Trading is still open.');
  if (db.tripwire.tripped) throw httpErr(423, 'The Qubit has collapsed. Launches are closed.');
  const p = await platform();
  if (!p) throw httpErr(503, 'Launches open once the platform is set up.');
  const { creator, name, symbol, description = '', image, twitter: rawX = '', devBuy = 0 } = req.body || {};
  const twitter = normX(rawX);
  const dev = Number(devBuy) || 0;
  if (dev < 0 || dev > LL.RAISE_USDC) throw httpErr(400, `Dev buy must be between 0 and ${LL.RAISE_USDC} USDC`);
  const devBuyRaw = Math.floor(dev * 10 ** QUOTE_DECIMALS);
  if (devBuyRaw > 0) {
    // A dev buy is paid in USDC from the launching wallet. Check first, so the error is one a person can act on.
    const have = await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, pk(creator, 'creator'))).then((b) => Number(b.value.amount)).catch(() => 0);
    if (have < devBuyRaw) throw httpErr(400, have === 0
      ? `This wallet has no USDC. A dev buy is paid in USDC, so add at least ${dev} USDC to it, or set the dev buy to None.`
      : `This wallet has ${(have / 10 ** QUOTE_DECIMALS).toFixed(2)} USDC, which is less than the ${dev} USDC dev buy. Add USDC or lower the dev buy.`);
  }
  const creatorPk = pk(creator, 'wallet');
  if (!name || name.length > 32) throw httpErr(400, 'Name is required (max 32 characters)');
  if (!symbol || !/^[A-Za-z0-9]{1,10}$/.test(symbol)) throw httpErr(400, 'Ticker: 1–10 letters or numbers');
  if (!image || !String(image).startsWith(baseUrl(req) + '/media/')) throw httpErr(400, 'Upload an image first');
  const draft = { name: name.trim(), symbol: symbol.toUpperCase(), description: String(description).slice(0, 500), image, twitter };
  const pair = Keypair.generate();
  const mint = pair.publicKey.toBase58();
  const built = await LL.buildLaunch(connection, {
    creator: creatorPk, platformId: p.id, platformFeeRate: p.raw.feeRate, name: draft.name, symbol: draft.symbol,
    uri: `${baseUrl(req)}/meta/${mint}.json`, pair, devBuyRaw,
  }).catch((e) => {
    const m = String(e.message || e);
    if (/buy token accounts|mintB/.test(m)) throw httpErr(400, 'This wallet has no USDC for the dev buy. Add USDC to it, or set the dev buy to None.');
    throw httpErr(400, 'Could not build launch: ' + m.slice(0, 200));
  });
  db.pending[mint] = { mint, pool: built.poolId, creator: creatorPk.toBase58(), ...draft, createdAt: Date.now() };
  save();
  res.json({ txs: built.transactions.map(b64), mint: built.mint, pool: built.poolId });
}));

// The creator can add or change the coin's X link after launch by signing a message with their wallet.
// For coins launched on qanary.fun this also updates the token metadata, which this server hosts.
app.post('/api/coins/:mint/x', wrap(async (req, res) => {
  const coin = db.coins[req.params.mint];
  if (!coin?.live) throw httpErr(404, 'Coin not found');
  const { twitter: rawX = '', ts, signature } = req.body || {};
  const twitter = normX(rawX);
  if (!(Math.abs(Date.now() - Number(ts)) < 5 * 60_000)) throw httpErr(400, 'Request expired, try again');
  const message = `qanary: set X link for ${coin.mint} to ${twitter || '(none)'} at ${ts}`;
  let ok = false;
  try { ok = ed25519.verify(Buffer.from(signature, 'base64'), new TextEncoder().encode(message), new PublicKey(coin.creator).toBytes()); } catch {}
  if (!ok) throw httpErr(403, 'Only the coin creator can change its X link');
  coin.twitter = twitter; save(); poolCache.delete(coin.mint);
  res.json({ ok: true, twitter });
}));

app.post('/api/swap/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'Circuit breaker is on: trading is paused.');
  const { owner, mint, side, amount, slippageBps = 500 } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  const coin = db.coins[mint];
  if (!coin?.live) throw httpErr(404, 'Coin not found');
  const amt = Number(amount);
  if (!(amt > 0)) throw httpErr(400, 'Enter an amount');
  const p = await platform();
  const amountRaw = Math.floor(amt * 10 ** (side === 'sell' ? BASE_DECIMALS : QUOTE_DECIMALS)).toString();
  const tx = await LL.buildTrade(connection, {
    owner: ownerPk, mint, poolId: coin.pool, side, amountRaw,
    slippageBps: Math.min(Math.max(Number(slippageBps) || 500, 50), 3000), platformFeeRate: p.raw.feeRate,
  });
  res.json({ txs: [b64(tx)] });
}));

// Lifeboat ticket: a memo signed by the holder, holding only a hash of their secret phrase.
app.post('/api/lifeboat/build', wrap(async (req, res) => {
  const { owner, commitment } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  if (!/^[0-9a-f]{64}$/.test(commitment || '')) throw httpErr(400, 'Bad commitment');
  const tx = new Transaction().add(new TransactionInstruction({
    programId: MEMO_PROGRAM, keys: [{ pubkey: ownerPk, isSigner: true, isWritable: false }], data: Buffer.from(LIFEBOAT_PREFIX + commitment, 'utf8'),
  }));
  res.json({ txs: [await finalizeLegacy(tx, ownerPk)] });
}));
app.get('/api/lifeboat/:wallet', (req, res) => res.json(db.tickets.filter((t) => t.wallet === req.params.wallet)));

// Anyone can top up the bounty with USDC.
app.post('/api/bounty/fund/build', wrap(async (req, res) => {
  const { owner, amount } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  const amt = Math.floor(Number(amount) * 10 ** QUOTE_DECIMALS);
  if (!(amt > 0)) throw httpErr(400, 'Enter an amount');
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(ownerPk, TRIPWIRE_ATA, TRIPWIRE.address, USDC_MINT),
    createTransferCheckedInstruction(getAssociatedTokenAddressSync(USDC_MINT, ownerPk), USDC_MINT, TRIPWIRE_ATA, ownerPk, BigInt(amt), QUOTE_DECIMALS),
  );
  res.json({ txs: [await finalizeLegacy(tx, ownerPk)] });
}));

// ── SOL → USDC, for wallets that hold SOL but want a USDC dev buy ────────
// Uses Raydium's Trade API: quote an exact USDC output, then build the swap for the wallet to sign.
const WSOL = 'So11111111111111111111111111111111111111112';
const TRADE_API = 'https://transaction-v1.raydium.io';
const LAUNCH_SOL_RESERVE = 0.05 * 1e9; // keep this much SOL back for the launch itself
async function quoteUsdcOut(usdcRaw) {
  const u = `${TRADE_API}/compute/swap-base-out?inputMint=${WSOL}&outputMint=${USDC_MINT.toBase58()}&amount=${usdcRaw}&slippageBps=100&txVersion=V0`;
  const q = await fetch(u, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } }).then((r) => r.json());
  if (!q?.success || !q.data) throw httpErr(502, 'Could not get a SOL to USDC price right now. Try again in a moment.');
  // base-out: inputAmount is the expected SOL, otherAmountThreshold the most SOL it may take with slippage
  return { quote: q, solIn: Number(q.data.inputAmount), solMax: Number(q.data.otherAmountThreshold || q.data.inputAmount) };
}
app.get('/api/usdc-swap/quote', wrap(async (req, res) => {
  const raw = Math.ceil(Number(req.query.usdc || 0) * 10 ** QUOTE_DECIMALS);
  if (!(raw > 0)) throw httpErr(400, 'Enter an amount');
  const { solIn, solMax } = await quoteUsdcOut(raw);
  res.json({ sol: solIn / 1e9, solMax: solMax / 1e9, reserve: LAUNCH_SOL_RESERVE / 1e9 });
}));
app.post('/api/usdc-swap/build', wrap(async (req, res) => {
  if (LAUNCHES_PAUSED) throw httpErr(503, 'Launches are paused for now. Trading is still open.');
  if (db.tripwire.tripped) throw httpErr(423, 'The Qubit has collapsed. Launches are closed.');
  const owner = pk(req.body?.owner, 'wallet');
  const raw = Math.ceil(Number(req.body?.usdc || 0) * 10 ** QUOTE_DECIMALS);
  if (!(raw > 0) || raw > LL.RAISE_USDC * 10 ** QUOTE_DECIMALS) throw httpErr(400, 'Enter an amount');
  const { quote, solIn, solMax } = await quoteUsdcOut(raw);
  const lamports = await connection.getBalance(owner);
  if (lamports < solMax + LAUNCH_SOL_RESERVE) {
    throw httpErr(400, `Not enough SOL. The swap needs about ${(solMax / 1e9).toFixed(3)} SOL plus ${(LAUNCH_SOL_RESERVE / 1e9).toFixed(2)} SOL for the launch, and this wallet has ${(lamports / 1e9).toFixed(3)} SOL.`);
  }
  const t = await fetch(`${TRADE_API}/transaction/swap-base-out`, {
    method: 'POST', signal: AbortSignal.timeout(12_000), headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ computeUnitPriceMicroLamports: '50000', swapResponse: quote, txVersion: 'V0', wallet: owner.toBase58(), wrapSol: true, unwrapSol: false }),
  }).then((r) => r.json());
  const txs = (Array.isArray(t?.data) ? t.data : t?.data ? [t.data] : []).map((d) => d.transaction).filter(Boolean);
  if (!t?.success || !txs.length) throw httpErr(502, 'Could not build the SOL to USDC swap: ' + String(t?.msg || 'no transaction returned').slice(0, 160));
  res.json({ txs, sol: solIn / 1e9, solMax: solMax / 1e9 });
}));

// ── Disposable wallets ────────────────────────────────────────────────
// A throwaway keypair made in the buyer's browser. The main wallet only ever signs a plain
// transfer into it; the disposable wallet signs the trades and holds the coins. The server
// never sees its key: it only builds unsigned transactions and reads public balances.
const DISPOSABLE_SOL = 10_000_000;      // top the wallet up to 0.01 SOL when it runs low
const DISPOSABLE_SOL_LOW = 5_000_000;

async function tokenAccounts(owner) {
  const { value } = await connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID });
  return value.map((a) => {
    const i = a.account.data.parsed.info;
    return { account: a.pubkey, mint: i.mint, raw: BigInt(i.tokenAmount.amount), decimals: i.tokenAmount.decimals, ui: Number(i.tokenAmount.uiAmountString || 0) };
  });
}

app.get('/api/disposable/:address', wrap(async (req, res) => {
  const owner = pk(req.params.address, 'wallet');
  const [lamports, accs] = await Promise.all([connection.getBalance(owner), tokenAccounts(owner)]);
  const usdc = accs.find((a) => a.mint === USDC_MINT.toBase58());
  const tokens = accs.filter((a) => a.mint !== USDC_MINT.toBase58() && a.raw > 0n).map((a) => {
    const c = db.coins[a.mint];
    return { mint: a.mint, amount: a.ui, name: c?.name || null, symbol: c?.symbol || null, image: c?.image || null, onQpad: !!c?.live };
  });
  res.json({ address: owner.toBase58(), sol: lamports / 1e9, usdc: usdc?.ui || 0, tokens, emptyAccounts: accs.filter((a) => a.raw === 0n).length });
}));

// Main wallet -> disposable wallet: USDC for the buy, plus a little SOL for network fees when it is low.
app.post('/api/disposable/fund/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'Circuit breaker is on: trading is paused.');
  const { owner, disposable, amount } = req.body || {};
  const from = pk(owner, 'wallet'), to = pk(disposable, 'disposable wallet');
  if (from.equals(to)) throw httpErr(400, 'That is the same wallet');
  const amt = Math.floor(Number(amount || 0) * 10 ** QUOTE_DECIMALS);
  if (!(amt >= 0)) throw httpErr(400, 'Enter an amount');
  const tx = new Transaction();
  const lamports = await connection.getBalance(to);
  const sol = lamports < DISPOSABLE_SOL_LOW ? DISPOSABLE_SOL - lamports : 0;
  if (sol > 0) tx.add(SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: sol }));
  if (amt > 0) {
    const toAta = getAssociatedTokenAddressSync(USDC_MINT, to);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(from, toAta, to, USDC_MINT),
      createTransferCheckedInstruction(getAssociatedTokenAddressSync(USDC_MINT, from), USDC_MINT, toAta, from, BigInt(amt), QUOTE_DECIMALS),
    );
  }
  if (!tx.instructions.length) return res.json({ txs: [], sol: 0 });
  res.json({ txs: [await finalizeLegacy(tx, from)], sol: sol / 1e9 });
}));

// Disposable wallet -> main wallet. what: 'usdc' | 'token' (with mint) | 'tokens' (everything it holds) | 'sol'.
app.post('/api/disposable/sweep/build', wrap(async (req, res) => {
  const { disposable, to, what, mint } = req.body || {};
  const from = pk(disposable, 'disposable wallet'), dest = pk(to, 'wallet');
  if (from.equals(dest)) throw httpErr(400, 'That is the same wallet');
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  if (what === 'sol') {
    // No priority fee here, so the network fee is exactly 5000 lamports and the wallet can be emptied to zero.
    const lamports = await connection.getBalance(from);
    if (lamports <= 5000) throw httpErr(400, 'No SOL to withdraw');
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: from, toPubkey: dest, lamports: lamports - 5000 }));
    tx.feePayer = from; tx.recentBlockhash = blockhash;
    return res.json({ txs: [tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64')] });
  }
  const accs = await tokenAccounts(from);
  const want = what === 'usdc' ? [USDC_MINT.toBase58()] : what === 'token' ? [pk(mint, 'mint').toBase58()] : null;
  const picked = accs.filter((a) => (want ? want.includes(a.mint) : true)).slice(0, 5);
  if (!picked.length || (want && picked.every((a) => a.raw === 0n))) throw httpErr(400, 'Nothing to withdraw');
  const tx = new Transaction();
  for (const a of picked) {
    const m = new PublicKey(a.mint);
    if (a.raw > 0n) {
      const destAta = getAssociatedTokenAddressSync(m, dest);
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(from, destAta, dest, m),
        createTransferCheckedInstruction(a.account, m, destAta, from, a.raw, a.decimals),
      );
    }
    tx.add(createCloseAccountInstruction(a.account, from, from)); // empty account: its rent comes back as SOL
  }
  res.json({ txs: [await finalizeLegacy(tx, from)], more: accs.length > picked.length && !want });
}));

// Creators claim their share of trading fees (USDC).
app.get('/api/creator/:wallet', wrap(async (req, res) => {
  res.json({ owedUsdc: await LL.creatorFeesOwed(connection, pk(req.params.wallet)) });
}));
app.post('/api/creator/claim/build', wrap(async (req, res) => {
  const creator = pk(req.body?.owner, 'wallet');
  res.json({ txs: [b64(await LL.buildClaimCreator(connection, { creator }))] });
}));

// Submit a signed transaction (legacy or v0), then record what it did.
function decode(raw) {
  try { const v = VersionedTransaction.deserialize(raw); const m = v.message;
    return { signers: m.staticAccountKeys.slice(0, m.header.numRequiredSignatures).map((k) => k.toBase58()), memo: null, v };
  } catch { const t = Transaction.from(raw); return { signers: t.signatures.map((s) => s.publicKey.toBase58()), t }; }
}
app.post('/api/send', wrap(async (req, res) => {
  const { tx, kind, mint, owner, commitment } = req.body || {};
  if (!tx) throw httpErr(400, 'Missing transaction');
  const raw = Buffer.from(tx, 'base64');
  const d = decode(raw);
  if (kind === 'lifeboat') {
    const t = Transaction.from(raw);
    const memo = t.instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM));
    if (!memo || memo.data.toString('utf8') !== LIFEBOAT_PREFIX + commitment || !d.signers.includes(owner)) throw httpErr(400, 'Ticket mismatch');
  }
  const sig = await connection.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 });
  const start = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const { value } = await connection.getSignatureStatuses([sig]);
    const s = value[0];
    if (s?.err) throw httpErr(400, 'Transaction failed on-chain: ' + JSON.stringify(s.err));
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) break;
    if (Date.now() - start > 75_000) throw httpErr(504, 'Not confirmed in time. Check your wallet history before trying again.');
    if ((Date.now() - start) % 6000 < 1500) connection.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
  }
  if (kind === 'launch' && db.pending[mint] && d.signers.includes(mint)) {
    db.coins[mint] = { ...db.pending[mint], live: true, launchTx: sig };
    delete db.pending[mint];
    save();
  }
  if (kind === 'lifeboat') { db.tickets.push({ wallet: owner, commitment, tx: sig, at: Date.now() }); save(); }
  if (kind === 'platform') await platform(true);
  poolCache.delete(mint);
  res.json({ signature: sig });
}));

// ---------- admin (platform wallet signs everything; the server holds no keys) ----------
function requireAdmin(wallet) {
  if (!ADMIN_WALLET) throw httpErr(503, 'Set ADMIN_WALLET on the server first.');
  if (pk(wallet).toBase58() !== ADMIN_WALLET.toBase58()) throw httpErr(403, 'Not the admin wallet');
  return ADMIN_WALLET;
}
app.get('/api/admin/info', wrap(async (_req, res) => {
  const p = await LL.readPlatform(connection, ADMIN_WALLET, true);
  const cfg = await LL.findUsdcConfig(connection);
  let cpmm = [];
  try { cpmm = await LL.cpmmConfigs(); } catch (e) { console.warn('cpmm configs', e.message); }
  res.json({
    platform: p ? { id: p.id, exists: p.exists, name: p.name || null, feeRate: p.feeRate, creatorFeeRate: p.creatorFeeRate, unclaimedUsdc: p.unclaimedUsdc, claimWallet: p.claimWallet || null } : null,
    keeper: { ...keeper.status(), sol: (await connection.getBalance(KEEPER.publicKey).catch(() => 0)) / 1e9 },
    usdcConfig: cfg ? { id: cfg.id.toBase58(), index: cfg.index, tradeFeeRate: Number(cfg.info.tradeFeeRate.toString()), minFundRaisingUsdc: Number(cfg.info.minFundRaisingB.toString()) / 1e6 } : null,
    cpmm, fees: LL.FEES, lp: LL.LP_SCALE, raiseUsdc: LL.RAISE_USDC,
  });
}));
app.post('/api/admin/platform/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const existing = await LL.readPlatform(connection, admin, true);
  if (existing?.exists) throw httpErr(409, 'Platform already exists: ' + existing.id);
  const cpConfigId = pk(req.body?.cpConfigId, 'CPMM config');
  const web = PUBLIC_URL || baseUrl(req);
  const { transaction, platformId } = await LL.buildCreatePlatform(connection, { admin, claimWallet: KEEPER.publicKey, cpConfigId, web, img: `${web}/qpad-logo.jpg` });
  res.json({ txs: [b64(transaction)], platformId });
}));
app.post('/api/admin/claim/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const p = await platform(true);
  if (!p) throw httpErr(404, 'No platform yet');
  res.json({ txs: [b64(await LL.buildClaimPlatform(connection, { admin, platformId: p.id }))] });
}));
// Feed the canary: move USDC from the admin wallet into the tripwire's USDC account.
app.post('/api/admin/feed/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const amt = Math.floor(Number(req.body?.amount) * 10 ** QUOTE_DECIMALS);
  if (!(amt > 0)) throw httpErr(400, 'Enter an amount');
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(admin, TRIPWIRE_ATA, TRIPWIRE.address, USDC_MINT),
    createTransferCheckedInstruction(getAssociatedTokenAddressSync(USDC_MINT, admin), USDC_MINT, TRIPWIRE_ATA, admin, BigInt(amt), QUOTE_DECIMALS),
  );
  res.json({ txs: [await finalizeLegacy(tx, admin)] });
}));

// ---------- keeper: claims platform fees on a schedule and feeds the canary ----------
const KEEPER = loadKeeper(DATA_DIR);
const keeper = startKeeper({
  connection, keeper: KEEPER, admin: ADMIN_WALLET, tripwire: TRIPWIRE.address, tripwireAta: TRIPWIRE_ATA,
  db, save, isTripped: () => db.tripwire.tripped,
});
app.get('/api/keeper', wrap(async (_req, res) => {
  const sol = await connection.getBalance(KEEPER.publicKey).catch(() => 0);
  // Only cycles that fed the current Qubit wallet (the list restarts when the wallet changes).
  const since = db.retiredQubits?.at(-1)?.at || 0;
  const runs = (db.keeper?.runs || []).filter((r) => r.splitTx && r.at > since).slice(-12).reverse()
    .map((r) => ({ at: r.at, fed: r.fed, claimTx: r.claimTx || null, splitTx: r.splitTx }));
  res.json({ ...keeper.status(), sol: sol / 1e9, runs });
}));
app.post('/api/admin/keeper/run', wrap(async (req, res) => {
  requireAdmin(req.body?.admin);
  res.json(await keeper.tick('manual'));
}));
app.post('/api/admin/platform/rebrand/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const p = await platform(true);
  if (!p?.exists) throw httpErr(404, 'No platform yet');
  const web = PUBLIC_URL || baseUrl(req);
  const txs = await LL.buildRebrand(connection, { admin, platformId: p.id, name: 'Qpad', web, img: `${web}/qpad-logo.jpg` });
  res.json({ txs: txs.map(b64) });
}));
app.post('/api/admin/keeper/point/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const p = await platform(true);
  if (!p?.exists) throw httpErr(404, 'No platform yet');
  res.json({ txs: [b64(await LL.buildSetClaimWallet(connection, { admin, platformId: p.id, wallet: KEEPER.publicKey }))] });
}));

// ---------- indexer: coins launched under the Qanary platform from anywhere (Proxima, Raydium...) ----------
startIndexer({ connection, db, save, getPlatformId: async () => { const p = await platform().catch(() => null); return p?.exists ? p.id : null; } });

// ---------- frontend ----------
const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist, { index: false, maxAge: '1h' }));
app.get(/^\/(?!api|meta|media).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.listen(PORT, () => console.log(`Qanary on :${PORT} · tripwire ${TRIPWIRE.address.toBase58()}`));
