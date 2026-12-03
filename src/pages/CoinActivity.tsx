import { useEffect, useState } from 'react';
import { api, usd, short, solscan, ago } from '../api';

type Trade = { t: number; side: 'buy' | 'sell'; usdc: number; tokens: number; owner: string; sig: string };
type Candle = { t: number; o: number; h: number; l: number; c: number };
type Activity = { trades: Trade[]; candles: Candle[]; holders: { owner: string; pct: number }[]; source: string };

const fmtMc = (v: number) => v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;

function Chart({ candles, trades, supply, currentMc }: { candles: Candle[]; trades: Trade[]; supply: number; currentMc?: number }) {
  const W = 640, H = 260, P = { l: 8, r: 58, t: 14, b: 22 };
  let bars: Candle[] = candles.filter((c) => c.c > 0);
  if (bars.length < 2) {
    // build a simple series from trades (price = USDC / tokens)
    const pts = [...trades].filter((t) => t.tokens > 0 && t.usdc > 0).sort((a, b) => a.t - b.t).map((t) => ({ t: t.t, p: t.usdc / t.tokens }));
    bars = pts.map((x, i) => { const prev = i ? pts[i - 1].p : x.p; return { t: x.t, o: prev, c: x.p, h: Math.max(prev, x.p), l: Math.min(prev, x.p) }; });
  }
  if (bars.length < 1) {
    return (
      <div className="chart-empty">
        <svg viewBox={`0 0 ${W} ${H}`}><path d={`M ${P.l} ${H - 60} L ${W - P.r} ${H - 60}`} stroke="var(--ink)" strokeWidth="2.5" strokeDasharray="6 8" fill="none" /></svg>
        <p>No trades yet. Market cap starts at {fmtMc(currentMc || 4000)}. Be the first buyer.</p>
      </div>
    );
  }
  const mc = (p: number) => p * supply;
  const hi = Math.max(...bars.map((b) => mc(b.h))) * 1.06, lo = Math.min(...bars.map((b) => mc(b.l))) * 0.94;
  const x = (i: number) => P.l + (i + 0.5) * ((W - P.l - P.r) / bars.length);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo || 1)) * (H - P.t - P.b);
  const bw = Math.max(2, Math.min(14, ((W - P.l - P.r) / bars.length) * 0.6));
  const line = bars.map((b, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(mc(b.c)).toFixed(1)}`).join(' ');
  const ticks = [0, 0.5, 1].map((k) => lo + (hi - lo) * k);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="coin-chart">
      {ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" /><text x={W - P.r + 6} y={y(v) + 4}>{fmtMc(v)}</text></g>)}
      <path d={`${line} L ${x(bars.length - 1)} ${H - P.b} L ${x(0)} ${H - P.b} Z`} fill="rgba(245,200,66,.08)" />
      {bars.length > 1 && bars.map((b, i) => {
        const up = b.c >= b.o;
        return (
          <g key={i}>
            <line x1={x(i)} x2={x(i)} y1={y(mc(b.h))} y2={y(mc(b.l))} stroke={up ? '#45c27a' : '#f0616d'} strokeWidth="1.2" />
            <rect x={x(i) - bw / 2} width={bw} y={y(mc(Math.max(b.o, b.c)))} height={Math.max(1.5, Math.abs(y(mc(b.o)) - y(mc(b.c))))}
              fill={up ? '#45c27a' : '#f0616d'} stroke={up ? '#45c27a' : '#f0616d'} strokeWidth="1.2" rx="1.5" />
          </g>
        );
      })}
      <path d={line} fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeDasharray="2 4" opacity=".35" />
    </svg>
  );
}

export default function CoinActivity({ mint, supply, marketCap, symbol }: { mint: string; supply: number; marketCap?: number; symbol: string }) {
  const [a, setA] = useState<Activity | null>(null);
  const [tab, setTab] = useState<'trades' | 'holders'>('trades');
  useEffect(() => {
    const load = () => api<Activity>(`/api/coins/${mint}/activity`).then(setA).catch(() => {});
    load(); const t = setInterval(load, 12_000); return () => clearInterval(t);
  }, [mint]);
  return (
    <>
      <div className="chart-box sticker">
        <div className="row between small"><b>Market cap</b><span className="muted">USDC · updates live</span></div>
        {a ? <Chart candles={a.candles} trades={a.trades} supply={supply || 1e9} currentMc={marketCap} /> : <div className="chart-empty"><p className="muted">Loading chart…</p></div>}
      </div>
      <div className="activity sticker">
        <div className="act-tabs">
          <button className={tab === 'trades' ? 'on' : ''} onClick={() => setTab('trades')}>Trades {a ? `(${a.trades.length})` : ''}</button>
          <button className={tab === 'holders' ? 'on' : ''} onClick={() => setTab('holders')}>Top holders</button>
        </div>
        {!a ? <p className="muted small">Loading…</p> : tab === 'trades' ? (
          a.trades.length ? (
            <div className="trades-wrap"><table className="trades">
              <thead><tr><th>Account</th><th>Type</th><th>USDC</th><th>${symbol}</th><th>When</th><th>Tx</th></tr></thead>
              <tbody>
                {a.trades.map((t) => (
                  <tr key={t.sig}>
                    <td className="mono"><a href={solscan(t.owner)} target="_blank" rel="noreferrer">{short(t.owner)}</a></td>
                    <td><span className={t.side === 'buy' ? 'pill buy' : 'pill sell'}>{t.side}</span></td>
                    <td className="mono">{usd(t.usdc, 2)}</td>
                    <td className="mono">{t.tokens >= 1e6 ? `${(t.tokens / 1e6).toFixed(2)}M` : t.tokens.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                    <td className="muted">{ago(t.t)}</td>
                    <td><a href={solscan(t.sig, 'tx')} target="_blank" rel="noreferrer">view</a></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          ) : <p className="muted small">No trades yet.</p>
        ) : (
          a.holders.length ? (
            <ol className="holders">
              {a.holders.map((h) => (
                <li key={h.owner}><a className="mono" href={solscan(h.owner)} target="_blank" rel="noreferrer">{short(h.owner)}</a>
                  <span className="hbar"><i style={{ width: `${Math.min(100, h.pct * 2)}%` }} /></span><b className="mono">{h.pct}%</b></li>
              ))}
            </ol>
          ) : <p className="muted small">Only the bonding curve holds tokens so far.</p>
        )}
      </div>
    </>
  );
}
