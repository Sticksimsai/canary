import { useEffect, useState } from 'react';
import { api, usd, short, solscan, ago } from '../api';
import { PREVIEW, demoActivity } from '../demo';

type Trade = { t: number; side: 'buy' | 'sell'; usdc: number; tokens: number; owner: string; sig: string };
type Candle = { t: number; o: number; h: number; l: number; c: number };
type Activity = { trades: Trade[]; candles: Candle[]; holders: { owner: string; pct: number }[]; source: string };

const fmtMc = (v: number) => v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(0)}`;

type Bar = Candle & { v: number; buys: number; sells: number };
const TFS: [string, number][] = [['1m', 60], ['5m', 300], ['15m', 900], ['1h', 3600], ['4h', 14400]];

// Merge 1-minute candles and trades into bars of the chosen size, with volume from trades.
function buildBars(candles: Candle[], trades: Trade[], sec: number): Bar[] {
  const ms = sec * 1000, map = new Map<number, Bar>();
  const at = (t: number) => Math.floor(t / ms) * ms;
  const src: Candle[] = candles.filter((c) => c.c > 0).sort((x, y) => x.t - y.t);
  if (src.length < 2) {
    const pts = [...trades].filter((t) => t.tokens > 0 && t.usdc > 0).sort((x, y) => x.t - y.t);
    pts.forEach((t, i) => { const p = t.usdc / t.tokens, prev = i ? pts[i - 1].usdc / pts[i - 1].tokens : p; src.push({ t: t.t, o: prev, c: p, h: Math.max(prev, p), l: Math.min(prev, p) }); });
  }
  for (const c of src) {
    const k = at(c.t), b = map.get(k);
    if (!b) map.set(k, { t: k, o: c.o, h: c.h, l: c.l, c: c.c, v: 0, buys: 0, sells: 0 });
    else { b.h = Math.max(b.h, c.h); b.l = Math.min(b.l, c.l); b.c = c.c; }
  }
  for (const t of trades) { const b = map.get(at(t.t)); if (b) { b.v += t.usdc; t.side === 'buy' ? b.buys++ : b.sells++; } }
  return [...map.values()].sort((x, y) => x.t - y.t).slice(-140);
}

function Chart({ candles, trades, supply, currentMc }: { candles: Candle[]; trades: Trade[]; supply: number; currentMc?: number }) {
  const [tf, setTf] = useState(300);
  const [mode, setMode] = useState<'candles' | 'line'>('candles');
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 380, P = { l: 6, r: 64, t: 12, b: 24 }, VOL = 64;
  const bars = buildBars(candles, trades, tf);
  const head = (
    <div className="chart-head">
      <div className="seg">{TFS.map(([l, s]) => <button key={l} className={tf === s ? 'on' : ''} onClick={() => setTf(s)}>{l}</button>)}</div>
      <div className="seg"><button className={mode === 'candles' ? 'on' : ''} onClick={() => setMode('candles')}>Candles</button><button className={mode === 'line' ? 'on' : ''} onClick={() => setMode('line')}>Line</button></div>
    </div>
  );
  if (!bars.length) {
    return <>{head}<div className="chart-empty"><p>No trades yet. Market cap starts at {fmtMc(currentMc || 4000)}. Be the first buyer.</p></div></>;
  }
  const mc = (p: number) => p * supply;
  const GRAD = 40000;
  const rawHi = Math.max(...bars.map((b) => mc(b.h))), rawLo = Math.min(...bars.map((b) => mc(b.l)));
  const pad = (rawHi - rawLo || rawHi * 0.1) * 0.12;
  const hi = rawHi + pad, lo = Math.max(0, rawLo - pad);
  const plotH = H - P.t - P.b - VOL - 10;
  const slot = (W - P.l - P.r) / Math.max(bars.length, 24);
  const x = (i: number) => P.l + (i + 0.5) * slot;
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo || 1)) * plotH;
  const bw = Math.max(2, Math.min(16, slot * 0.64));
  const vMax = Math.max(...bars.map((b) => b.v), 1), vTop = H - P.b - VOL;
  const line = bars.map((b, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(mc(b.c)).toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => lo + (hi - lo) * k);
  const last = bars[bars.length - 1], first = bars[0];
  const cur = hover !== null ? bars[hover] : last;
  const chg = first.o ? ((last.c - first.o) / first.o) * 100 : 0;
  const up = last.c >= first.o;
  const col = (b: Bar) => (b.c >= b.o ? 'var(--green)' : 'var(--red)');
  const tLabel = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((((e.clientX - r.left) / r.width) * W - P.l) / slot);
    setHover(i >= 0 && i < bars.length ? i : null);
  };
  const totalVol = trades.reduce((s, t) => s + t.usdc, 0), buys = trades.filter((t) => t.side === 'buy').length;
  return (
    <>
      {head}
      <div className="ohlc mono">
        <span>O <b>{fmtMc(mc(cur.o))}</b></span><span>H <b>{fmtMc(mc(cur.h))}</b></span><span>L <b>{fmtMc(mc(cur.l))}</b></span><span>C <b style={{ color: col(cur) }}>{fmtMc(mc(cur.c))}</b></span>
        <span>Vol <b>{usd(cur.v, 0)}</b></span><span className="muted">{tLabel(cur.t)}</span>
        <span className="push" style={{ color: up ? 'var(--green)' : 'var(--red)' }}>{chg >= 0 ? '+' : ''}{chg.toFixed(1)}% in view</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="coin-chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={up ? '#45c27a' : '#f0616d'} stopOpacity=".22" /><stop offset="1" stopColor={up ? '#45c27a' : '#f0616d'} stopOpacity="0" /></linearGradient></defs>
        {ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.05)" /><text x={W - P.r + 8} y={y(v) + 4}>{fmtMc(v)}</text></g>)}
        {GRAD > lo && GRAD < hi && <g><line x1={P.l} x2={W - P.r} y1={y(GRAD)} y2={y(GRAD)} stroke="var(--gold)" strokeDasharray="4 5" opacity=".7" /><text x={P.l + 4} y={y(GRAD) - 6} style={{ fill: 'var(--gold)' }}>graduation $40K</text></g>}
        {mode === 'line' ? (
          <><path d={`${line} L ${x(bars.length - 1)} ${vTop - 10} L ${x(0)} ${vTop - 10} Z`} fill="url(#area)" /><path d={line} fill="none" stroke={up ? 'var(--green)' : 'var(--red)'} strokeWidth="2" strokeLinejoin="round" /></>
        ) : bars.map((b, i) => (
          <g key={b.t}>
            <line x1={x(i)} x2={x(i)} y1={y(mc(b.h))} y2={y(mc(b.l))} stroke={col(b)} strokeWidth="1.2" />
            <rect x={x(i) - bw / 2} width={bw} y={y(mc(Math.max(b.o, b.c)))} height={Math.max(1.5, Math.abs(y(mc(b.o)) - y(mc(b.c))))} fill={col(b)} rx="1" />
          </g>
        ))}
        {bars.map((b, i) => <rect key={b.t} x={x(i) - bw / 2} width={bw} y={H - P.b - (b.v / vMax) * VOL} height={Math.max(0, (b.v / vMax) * VOL)} fill={col(b)} opacity=".35" />)}
        <line x1={P.l} x2={W - P.r} y1={vTop - 5} y2={vTop - 5} stroke="rgba(255,255,255,.06)" />
        <g><line x1={P.l} x2={W - P.r} y1={y(mc(last.c))} y2={y(mc(last.c))} stroke={col(last)} strokeDasharray="2 3" opacity=".6" />
          <rect x={W - P.r + 2} y={y(mc(last.c)) - 9} width={P.r - 4} height={18} rx="2" fill={col(last)} /><text x={W - P.r + 8} y={y(mc(last.c)) + 4} style={{ fill: '#0a0a0a', fontWeight: 600 }}>{fmtMc(mc(last.c))}</text></g>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="rgba(255,255,255,.25)" strokeDasharray="3 3" />}
        {[0, Math.floor(bars.length / 2), bars.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle">{tLabel(bars[i].t)}</text>)}
      </svg>
      <div className="chart-stats">
        <div><span>Volume (recent)</span><b>{usd(totalVol, 0)}</b></div>
        <div><span>Trades</span><b>{trades.length}</b></div>
        <div><span>Buys / sells</span><b><i style={{ color: 'var(--green)' }}>{buys}</i> / <i style={{ color: 'var(--red)' }}>{trades.length - buys}</i></b></div>
        <div><span>High in view</span><b>{fmtMc(rawHi)}</b></div>
        <div><span>Low in view</span><b>{fmtMc(rawLo)}</b></div>
      </div>
    </>
  );
}

export default function CoinActivity({ mint, supply, marketCap, symbol }: { mint: string; supply: number; marketCap?: number; symbol: string }) {
  const [a, setA] = useState<Activity | null>(null);
  const [tab, setTab] = useState<'trades' | 'holders'>('trades');
  useEffect(() => {
    if (mint === PREVIEW) { setA(demoActivity() as Activity); return; }
    const load = () => api<Activity>(`/api/coins/${mint}/activity`).then(setA).catch(() => {});
    load(); const t = setInterval(load, 12_000); return () => clearInterval(t);
  }, [mint]);
  return (
    <>
      <div className="chart-box sticker">
        <div className="row between small" style={{ marginBottom: 10 }}><b>Market cap chart</b><span className="muted">USDC · updates live</span></div>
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
