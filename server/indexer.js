// Finds every LaunchLab coin created under the Qanary platform, wherever it was launched
// (qanary.fun, Proxima, Raydium's site...), and adds it to the site.
import { PublicKey } from '@solana/web3.js';
import { LaunchpadPool } from '@raydium-io/raydium-sdk-v2';
import * as LL from './launchlab.js';

const METAPLEX = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const POOL_SIZE = LaunchpadPool.span;
const PLATFORM_OFFSET = LaunchpadPool.offsetOf('platformId');

const clean = (s) => String(s || '').replace(/\0+/g, '').trim();
const safeUrl = (u) => {
  try {
    const url = new URL(String(u || '').replace(/^ipfs:\/\//, 'https://ipfs.io/ipfs/'));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.toString();
  } catch { return ''; }
};

// Name, symbol and uri from the Metaplex metadata account.
async function onchainMeta(connection, mint) {
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX.toBuffer(), mint.toBuffer()], METAPLEX);
  const acc = await connection.getAccountInfo(pda);
  if (!acc) return null;
  const d = acc.data;
  let o = 1 + 32 + 32;
  const str = () => { const n = d.readUInt32LE(o); o += 4; const s = d.subarray(o, o + n).toString('utf8'); o += n; return clean(s); };
  return { name: str(), symbol: str(), uri: str() };
}

// The off-chain JSON (image, description, X link). Only public https hosts, small and quick.
async function offchainMeta(uri) {
  const url = safeUrl(uri);
  if (!url.startsWith('https://')) return {};
  const host = new URL(url).hostname;
  if (/^(localhost|[\d.]+|\[.*\])$/i.test(host) || host.endsWith('.local') || host.endsWith('.internal')) return {};
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'follow' });
    if (!r.ok) return {};
    const text = await r.text();
    if (text.length > 100_000) return {};
    const j = JSON.parse(text);
    return {
      image: safeUrl(j.image),
      description: clean(j.description).slice(0, 500),
      twitter: /^https:\/\/(x|twitter)\.com\//.test(j.twitter || '') ? j.twitter : '',
    };
  } catch { return {}; }
}

export function startIndexer({ connection, getPlatformId, db, save, everySec = 60 }) {
  const failed = new Map(); // pool -> retry after
  let busy = false;

  async function scan() {
    if (busy) return;
    busy = true;
    try {
      const platformId = await getPlatformId();
      if (!platformId) return;
      const accs = await connection.getProgramAccounts(LL.PROGRAM, {
        commitment: 'confirmed',
        filters: [{ dataSize: POOL_SIZE }, { memcmp: { offset: PLATFORM_OFFSET, bytes: platformId } }],
      });
      const known = new Set([...Object.values(db.coins), ...Object.values(db.archived || {})].map((c) => c.pool));
      let added = 0;
      for (const { pubkey, account } of accs) {
        const pool = pubkey.toBase58();
        if (known.has(pool) || (failed.get(pool) || 0) > Date.now()) continue;
        try {
          const p = LaunchpadPool.decode(account.data);
          if (!p.mintB.equals(LL.USDC_MINT)) { failed.set(pool, Infinity); continue; } // Qanary is USDC-only
          const mint = p.mintA.toBase58();
          if (db.coins[mint]?.live || db.archived?.[mint]) continue;
          // Launched through qanary.fun but its confirm never reached us: we already have the details.
          const pending = db.pending[mint];
          const meta = pending ? null : await onchainMeta(connection, p.mintA);
          const off = pending ? {} : await offchainMeta(meta?.uri);
          db.coins[mint] = {
            mint, pool, creator: p.creator.toBase58(),
            name: pending?.name || meta?.name || mint.slice(0, 6),
            symbol: pending?.symbol || meta?.symbol || '???',
            description: pending?.description ?? off.description ?? '',
            image: pending?.image || off.image || '',
            twitter: pending?.twitter || off.twitter || '',
            createdAt: pending?.createdAt || Date.now(), live: true, source: pending ? 'qanary' : 'external',
          };
          delete db.pending[mint];
          known.add(pool);
          added++;
        } catch (e) {
          failed.set(pool, Date.now() + 10 * 60_000);
          console.warn('indexer', pool, e.message);
        }
      }
      if (added) { save(); console.log(`indexer: added ${added} coin(s)`); }
    } catch (e) {
      console.warn('indexer scan failed', e.message);
    } finally { busy = false; }
  }

  setTimeout(scan, 20_000);
  setInterval(scan, everySec * 1000);
  return { scan };
}
