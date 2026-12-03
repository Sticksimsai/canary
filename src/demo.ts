// Sample data for the preview token page (/coin/preview). Nothing here is on-chain.
import type { Coin } from './api';

export const PREVIEW = 'preview';
const CREATOR = 'Samp1eCreatorWa11etForThePreviewPageOn1yxxxx';

// Small seeded generator so the preview chart looks the same on every visit.
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function demoActivity() {
  const r = rng(7), now = Date.now(), trades = [];
  let p = 4.0e-6;
  for (let i = 0; i < 180; i++) {
    const buy = r() > 0.4;
    p *= buy ? 1 + r() * 0.046 : 1 - r() * 0.028;
    const usdc = 15 + r() * r() * 420;
    trades.push({ sig: `preview${i}`, side: buy ? 'buy' as const : 'sell' as const, owner: i % 5 ? `Ho1der${i % 9}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` : CREATOR, usdc, tokens: usdc / p, t: now - (180 - i) * 150_000 });
  }
  const last = p;
  return {
    last,
    trades: trades.reverse(), candles: [], source: 'preview',
    holders: [[CREATOR, 2.4], ...[8.1, 5.6, 4.3, 3.9, 2.2, 1.7, 1.1].map((pct, i) => [`Ho1der${i}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`, pct])].map(([owner, pct]) => ({ owner: owner as string, pct: pct as number })),
  };
}

export function demoCoin(): Coin {
  const price = demoActivity().last, marketCap = price * 1e9;
  const progress = Math.min(0.95, Math.max(0.05, (marketCap - 4000) / 36000));
  return {
    mint: PREVIEW, pool: PREVIEW, creator: CREATOR, name: 'Lattice', symbol: 'LATT', description: '',
    image: '/art/coin.jpg', twitter: 'https://x.com/launchonqpad', createdAt: Date.now() - 7.5 * 3600e3,
    price, marketCap, supply: 1e9, raised: progress * 9611, target: 9611, progress, migrated: false,
  };
}
