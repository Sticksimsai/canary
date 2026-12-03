import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import BN from 'bn.js';
import {
  Connection, Keypair, PublicKey, Transaction, TransactionInstruction, ComputeBudgetProgram,
} from '@solana/web3.js';
import {
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
} from '@solana/spl-token';
import {
  DynamicBondingCurveClient, deriveDbcPoolAddress, getCurrentPoint, getPriceFromSqrtPrice,
} from '@meteora-ag/dynamic-bonding-curve-sdk';
import { deriveTripwire, TRIPWIRE_SEED } from './tripwire.js';
import { canaryCurve, USDC_MINT, BASE_DECIMALS, QUOTE_DECIMALS, TOTAL_SUPPLY } from './curve.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 10000;
const RPC_URL = process.env.RPC_URL || 'https://api.mainnet-beta.solana.com';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const ADMIN_WALLET = process.env.ADMIN_WALLET ? new PublicKey(process.env.ADMIN_WALLET) : null;
const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const LIFEBOAT_PREFIX = 'canary-lifeboat:v1:';

fs.mkdirSync(path.join(DATA_DIR, 'media'), { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');
const db = fs.existsSync(DB_FILE)
  ? JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
  : { configKey: null, coins: {}, tickets: [], pending: {}, tripwire: { tripped: false, seen: {} } };
db.tripwire ??= { tripped: false, seen: {} };
db.tickets ??= [];
db.pending ??= {};
const save = () => {
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
};
if (process.env.DBC_CONFIG && !db.configKey) db.configKey = process.env.DBC_CONFIG;

const connection = new Connection(RPC_URL, 'confirmed');
const dbc = new DynamicBondingCurveClient(connection, 'confirmed');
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

async function finalize(tx, feePayer, signers = []) {
  tx.instructions = [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }), ...tx.instructions];
  const { blockhash } = await connection.getLatestBlockhash('confirmed');
  tx.feePayer = feePayer;
  tx.recentBlockhash = blockhash;
  if (signers.length) tx.partialSign(...signers);
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
}
const toUi = (bn, decimals) => Number(bn.toString()) / 10 ** decimals;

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
const poolCache = new Map();
async function coinState(mint) {
  const coin = db.coins[mint];
  if (!coin) return null;
  const hit = poolCache.get(mint);
  if (hit && Date.now() - hit.at < 10_000) return { ...coin, ...hit.state };
  let state = {};
  try {
    const pool = await dbc.state.getPool(coin.pool);
    if (pool) {
      const p = pool.poolState ?? pool;
      const price = Number(getPriceFromSqrtPrice(p.sqrtPrice, BASE_DECIMALS, QUOTE_DECIMALS).toString());
      const cfg = await getConfig();
      const threshold = cfg ? toUi(cfg.migrationQuoteThreshold, QUOTE_DECIMALS) : 0;
      const raised = toUi(p.quoteReserve, QUOTE_DECIMALS);
      state = {
        price, marketCap: price * TOTAL_SUPPLY, raised,
        progress: threshold ? Math.min(1, raised / threshold) : 0,
        migrated: Boolean(p.isMigrated),
        volume: toUi(p.metrics?.totalTradingQuoteFee ?? new BN(0), QUOTE_DECIMALS) * 100,
      };
    }
  } catch (e) { state = { stateError: e.message }; }
  poolCache.set(mint, { at: Date.now(), state });
  return { ...coin, ...state };
}
let configCache = null;
async function getConfig() {
  if (!db.configKey) return null;
  if (configCache && Date.now() - configCache.at < 300_000) return configCache.cfg;
  const cfg = await dbc.state.getPoolConfig(db.configKey);
  configCache = { at: Date.now(), cfg };
  return cfg;
}

// ---------- Public API ----------
app.get('/healthz', (_req, res) => res.send('ok'));

app.get('/api/state', (_req, res) => res.json({
  tripwire: TRIPWIRE.address.toBase58(),
  tripwireAta: TRIPWIRE_ATA.toBase58(),
  tripwireSeed: TRIPWIRE_SEED,
  tripwireCounter: TRIPWIRE.counter,
  bountyUsdc: bounty.usdc,
  bountyUpdatedAt: bounty.updatedAt,
  tripped: db.tripwire.tripped,
  trippedAt: db.tripwire.trippedAt || null,
  trippedBy: db.tripwire.trippedBy || null,
  configKey: db.configKey,
  adminWallet: ADMIN_WALLET?.toBase58() || null,
  usdcMint: USDC_MINT.toBase58(),
  coins: Object.values(db.coins).filter((c) => c.live).length,
  tickets: db.tickets.length,
}));

app.get('/api/coins', wrap(async (_req, res) => {
  const live = Object.values(db.coins).filter((c) => c.live).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  res.json(await Promise.all(live.map((c) => coinState(c.mint))));
}));

app.get('/api/coins/:mint', wrap(async (req, res) => {
  const c = await coinState(req.params.mint);
  if (!c || !c.live) throw httpErr(404, 'Coin not found');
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

// Launch: server makes the mint keypair, signs for it, wallet signs as creator + payer.
app.post('/api/launch/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'The canary has tripped. Launches are closed.');
  if (!db.configKey) throw httpErr(503, 'Launches open once the platform config is set up.');
  const { creator, name, symbol, description = '', image, twitter = '' } = req.body || {};
  const creatorPk = pk(creator, 'wallet');
  if (!name || name.length > 32) throw httpErr(400, 'Name is required (max 32 characters)');
  if (!symbol || !/^[A-Za-z0-9$]{1,10}$/.test(symbol)) throw httpErr(400, 'Ticker: 1–10 letters or numbers');
  if (!image || !String(image).startsWith(baseUrl(req) + '/media/')) throw httpErr(400, 'Upload an image first');
  if (twitter && !/^https:\/\/(x|twitter)\.com\//.test(twitter)) throw httpErr(400, 'X link must start with https://x.com/');
  const mint = Keypair.generate();
  const config = new PublicKey(db.configKey);
  const pool = deriveDbcPoolAddress(USDC_MINT, mint.publicKey, config);
  const m = mint.publicKey.toBase58();
  db.pending[m] = {
    mint: m, pool: pool.toBase58(), creator: creatorPk.toBase58(), name: name.trim(),
    symbol: symbol.toUpperCase().replace(/^\$/, ''), description: String(description).slice(0, 500),
    image, twitter, createdAt: Date.now(),
  };
  save();
  const tx = await dbc.creator.createPool({
    baseMint: mint.publicKey, config, name: db.pending[m].name, symbol: db.pending[m].symbol,
    uri: `${baseUrl(req)}/meta/${m}.json`, payer: creatorPk, poolCreator: creatorPk,
  });
  res.json({ tx: await finalize(tx, creatorPk, [mint]), mint: m, pool: pool.toBase58() });
}));

// Buy/sell on the curve in USDC.
app.post('/api/swap/build', wrap(async (req, res) => {
  if (db.tripwire.tripped) throw httpErr(423, 'Circuit breaker is on: trading is paused.');
  const { owner, mint, side, amount, slippageBps = 300 } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  const coin = db.coins[mint];
  if (!coin?.live) throw httpErr(404, 'Coin not found');
  const amt = Number(amount);
  if (!(amt > 0)) throw httpErr(400, 'Enter an amount');
  const sell = side === 'sell';
  const amountIn = new BN(Math.floor(amt * 10 ** (sell ? BASE_DECIMALS : QUOTE_DECIMALS)).toString());
  const pool = await dbc.state.getPool(coin.pool);
  if (!pool) throw httpErr(404, 'Pool not found');
  const p = pool.poolState ?? pool;
  if (p.isMigrated) throw httpErr(409, 'This coin graduated. Trade it on Meteora or Jupiter.');
  const cfg = await getConfig();
  const currentPoint = await getCurrentPoint(connection, cfg.activationType);
  const quote = dbc.pool.swapQuote({
    virtualPool: pool.poolState ? pool : { poolState: pool }, config: cfg, swapBaseForQuote: sell, amountIn,
    slippageBps: Math.min(Math.max(Number(slippageBps) || 300, 10), 2000), currentPoint,
  });
  const tx = await dbc.pool.swap({
    owner: ownerPk, amountIn, minimumAmountOut: quote.minimumAmountOut,
    swapBaseForQuote: sell, pool: new PublicKey(coin.pool), referralTokenAccount: null, payer: ownerPk,
  });
  res.json({
    tx: await finalize(tx, ownerPk),
    expectedOut: toUi(quote.outputAmount, sell ? QUOTE_DECIMALS : BASE_DECIMALS),
    minOut: toUi(quote.minimumAmountOut, sell ? QUOTE_DECIMALS : BASE_DECIMALS),
  });
}));

// Lifeboat ticket: a memo signed by the holder, holding only a hash of their secret phrase.
app.post('/api/lifeboat/build', wrap(async (req, res) => {
  const { owner, commitment } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  if (!/^[0-9a-f]{64}$/.test(commitment || '')) throw httpErr(400, 'Bad commitment');
  const tx = new Transaction().add(new TransactionInstruction({
    programId: MEMO_PROGRAM, keys: [{ pubkey: ownerPk, isSigner: true, isWritable: false }],
    data: Buffer.from(LIFEBOAT_PREFIX + commitment, 'utf8'),
  }));
  res.json({ tx: await finalize(tx, ownerPk) });
}));
app.get('/api/lifeboat/:wallet', (req, res) => {
  res.json(db.tickets.filter((t) => t.wallet === req.params.wallet));
});

// Anyone can top up the bounty with USDC.
app.post('/api/bounty/fund/build', wrap(async (req, res) => {
  const { owner, amount } = req.body || {};
  const ownerPk = pk(owner, 'wallet');
  const amt = Math.floor(Number(amount) * 10 ** QUOTE_DECIMALS);
  if (!(amt > 0)) throw httpErr(400, 'Enter an amount');
  const from = getAssociatedTokenAddressSync(USDC_MINT, ownerPk);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(ownerPk, TRIPWIRE_ATA, TRIPWIRE.address, USDC_MINT),
    createTransferCheckedInstruction(from, USDC_MINT, TRIPWIRE_ATA, ownerPk, BigInt(amt), QUOTE_DECIMALS),
  );
  res.json({ tx: await finalize(tx, ownerPk) });
}));

// Submit a signed transaction, then record what it did.
app.post('/api/send', wrap(async (req, res) => {
  const { tx, kind, mint, owner, commitment } = req.body || {};
  if (!tx) throw httpErr(400, 'Missing transaction');
  const raw = Buffer.from(tx, 'base64');
  const sig = await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 });
  const latest = await connection.getLatestBlockhash('confirmed');
  const conf = await connection.confirmTransaction({ signature: sig, ...latest }, 'confirmed');
  if (conf.value.err) throw httpErr(400, 'Transaction failed on-chain: ' + JSON.stringify(conf.value.err));
  if (kind === 'launch' && db.pending[mint]) {
    const decoded = Transaction.from(raw);
    if (!decoded.signatures.some((s) => s.publicKey.toBase58() === mint)) throw httpErr(400, 'Mint mismatch');
    db.coins[mint] = { ...db.pending[mint], live: true, launchTx: sig };
    delete db.pending[mint];
    save();
  }
  if (kind === 'lifeboat' && owner && commitment) {
    const decoded = Transaction.from(raw);
    const memo = decoded.instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM));
    const signedBy = decoded.signatures.some((s) => s.publicKey.toBase58() === owner && s.signature);
    if (!memo || memo.data.toString('utf8') !== LIFEBOAT_PREFIX + commitment || !signedBy) throw httpErr(400, 'Ticket mismatch');
    db.tickets.push({ wallet: owner, commitment, tx: sig, at: Date.now() });
    save();
  }
  if (kind === 'config') await registerConfig(req.body.config);
  poolCache.delete(mint);
  res.json({ signature: sig });
}));

// ---------- Admin (platform wallet signs everything; server holds no keys) ----------
function requireAdmin(wallet) {
  if (!ADMIN_WALLET) throw httpErr(503, 'Set ADMIN_WALLET on the server first.');
  if (pk(wallet).toBase58() !== ADMIN_WALLET.toBase58()) throw httpErr(403, 'Not the admin wallet');
  return ADMIN_WALLET;
}
app.post('/api/admin/config/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  if (db.configKey) throw httpErr(409, 'Config already set: ' + db.configKey);
  const config = Keypair.generate();
  const tx = await dbc.partner.createConfig({
    config: config.publicKey, feeClaimer: admin, leftoverReceiver: admin, payer: admin,
    quoteMint: USDC_MINT, ...canaryCurve(),
  });
  res.json({ tx: await finalize(tx, admin, [config]), config: config.publicKey.toBase58() });
}));
async function registerConfig(address) {
  const cfg = await dbc.state.getPoolConfig(address);
  if (!cfg) throw httpErr(400, 'Config not found on-chain');
  if (!ADMIN_WALLET || !cfg.feeClaimer.equals(ADMIN_WALLET)) throw httpErr(403, 'Config fee claimer is not the admin');
  if (!cfg.quoteMint.equals(USDC_MINT)) throw httpErr(400, 'Config is not USDC-quoted');
  db.configKey = address;
  configCache = null;
  save();
}

// Feed the canary: claim a share of platform fees straight into the tripwire's USDC account.
app.post('/api/admin/feed/build', wrap(async (req, res) => {
  const admin = requireAdmin(req.body?.admin);
  const share = Math.min(Math.max(Number(req.body?.percent) || 25, 1), 100) / 100;
  const txs = [];
  let total = 0;
  for (const c of Object.values(db.coins).filter((x) => x.live)) {
    const pool = await dbc.state.getPool(c.pool);
    const p = pool?.poolState ?? pool;
    if (!p || p.partnerQuoteFee.isZero()) continue;
    const amt = new BN(Math.floor(Number(p.partnerQuoteFee.toString()) * share).toString());
    if (amt.isZero()) continue;
    total += toUi(amt, QUOTE_DECIMALS);
    const tx = await dbc.partner.claimPartnerTradingFee({
      pool: new PublicKey(c.pool), feeClaimer: admin, payer: admin,
      maxBaseAmount: new BN(0), maxQuoteAmount: amt, receiver: TRIPWIRE.address,
    });
    txs.push(await finalize(tx, admin));
  }
  res.json({ txs, totalUsdc: total });
}));

app.get('/api/admin/fees', wrap(async (_req, res) => {
  let partner = 0;
  for (const c of Object.values(db.coins).filter((x) => x.live)) {
    const pool = await dbc.state.getPool(c.pool);
    const p = pool?.poolState ?? pool;
    if (p) partner += toUi(p.partnerQuoteFee, QUOTE_DECIMALS);
  }
  res.json({ unclaimedPartnerUsdc: partner });
}));

// ---------- Frontend ----------
const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist, { index: false, maxAge: '1h' }));
app.get(/^\/(?!api|meta|media).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

app.listen(PORT, () => console.log(`Canary on :${PORT} · tripwire ${TRIPWIRE.address.toBase58()}`));
