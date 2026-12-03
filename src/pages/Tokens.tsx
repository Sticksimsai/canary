import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coin, compact, ago, short, usd } from '../api';
import { useCanary } from '../main';
import { CountUp, Reveal } from '../fx';
import { Progress } from './Home';
import { demoCoin } from '../demo';

type Filter = 'all' | 'live' | 'soon' | 'grad';
type Sort = 'mc' | 'new' | 'prog' | 'raised';
const SORTS: [Sort, string][] = [['mc', 'Market cap'], ['new', 'Newest'], ['prog', 'Closest to graduation'], ['raised', 'USDC raised']];
const prog = (c: Coin) => (c.migrated ? 1 : c.progress || 0);

function TokenCard({ c, sample = false, i = 0 }: { c: Coin; sample?: boolean; i?: number }) {
  const pct = Math.round(prog(c) * 100);
  return (
    <Link to={`/coin/${c.mint}`} className="tcard" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
      <div className="tcard-top">
        {c.image ? <img src={c.image} alt="" loading="lazy" /> : <span className="thumb-letter">{(c.symbol || '?')[0]}</span>}
        <div style={{ minWidth: 0 }}>
          <b>{c.name}</b>
          <span>${c.symbol} · {ago(c.createdAt)}</span>
        </div>
        {sample ? <em className="tag gold">Preview</em> : c.migrated ? <em className="tag gold">Graduated</em> : pct >= 70 ? <em className="tag">Graduating soon</em> : null}
      </div>
      <div className="tcard-nums">
        <div><span>Market cap</span><b>{compact(c.marketCap)}</b></div>
        <div><span>Price</span><b>${(c.price || 0).toPrecision(3)}</b></div>
        <div><span>USDC raised</span><b>{usd(c.raised)}</b></div>
      </div>
      <div className="tcard-prog">
        <Progress value={prog(c)} />
        <div><span>{c.migrated ? 'Trading on Raydium, liquidity locked' : `${pct}% to graduation`}</span><span className="mono">{sample ? 'sample' : short(c.creator)}</span></div>
      </div>
    </Link>
  );
}

function Leader({ label, c, value }: { label: string; c?: Coin; value: (c: Coin) => string }) {
  return (
    <div className="qcard tlead">
      <span className="qk">{label}</span>
      {c ? (
        <Link to={`/coin/${c.mint}`}>
          {c.image ? <img src={c.image} alt="" /> : <span className="thumb-letter">{(c.symbol || '?')[0]}</span>}
          <div><b>{c.name}</b><span>${c.symbol}</span></div>
          <strong>{value(c)}</strong>
        </Link>
      ) : <p>Nothing yet.</p>}
    </div>
  );
}

export default function Tokens() {
  const { coins, state } = useCanary();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('mc');
  const all = coins || [];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = all.filter((c) => !s || c.name.toLowerCase().includes(s) || c.symbol.toLowerCase().includes(s) || c.mint.toLowerCase() === s);
    if (filter === 'live') l = l.filter((c) => !c.migrated);
    if (filter === 'soon') l = l.filter((c) => !c.migrated && (c.progress || 0) >= 0.5);
    if (filter === 'grad') l = l.filter((c) => c.migrated);
    const by: Record<Sort, (c: Coin) => number> = { mc: (c) => c.marketCap || 0, new: (c) => c.createdAt, prog: (c) => (c.migrated ? -1 : c.progress || 0), raised: (c) => c.raised || 0 };
    return [...l].sort((a, b) => by[sort](b) - by[sort](a));
  }, [all, q, filter, sort]);

  const totalMc = all.reduce((s, c) => s + (c.marketCap || 0), 0);
  const inCurves = all.filter((c) => !c.migrated).reduce((s, c) => s + (c.raised || 0), 0);
  const grads = all.filter((c) => c.migrated).length;
  const top = [...all].sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0))[0];
  const newest = [...all].sort((a, b) => b.createdAt - a.createdAt)[0];
  const closest = all.filter((c) => !c.migrated).sort((a, b) => (b.progress || 0) - (a.progress || 0))[0];
  const count = (f: Filter) => f === 'all' ? all.length : f === 'live' ? all.length - grads : f === 'grad' ? grads : all.filter((c) => !c.migrated && (c.progress || 0) >= 0.5).length;

  return (
    <div className="qpage tokens">
      <div className="tk-head">
        <div><span className="eyebrow">Token dashboard</span><h1>Every coin on <em>Qpad</em></h1><p>All paired with USDC, none can be minted again, all watched by the Qubit.</p></div>
        <Link to="/launch" className="btn primary">Launch a coin</Link>
      </div>

      <div className="tk-stats">
        <div className="qcard"><span className="qk">Coins</span><div className="qmid"><CountUp value={all.length} decimals={0} prefix="" /></div><p>{grads} graduated</p></div>
        <div className="qcard"><span className="qk">Total market cap</span><div className="qmid"><CountUp value={totalMc} decimals={0} /></div><p>across every coin</p></div>
        <div className="qcard"><span className="qk">USDC in curves</span><div className="qmid"><CountUp value={inCurves} decimals={0} /></div><p>backing coins still on their curve</p></div>
        <div className="qcard"><span className="qk">Qubit bounty</span><div className="qmid"><i className="pip" /><CountUp value={state?.bountyUsdc ?? 0} /></div><p>{state?.tripped ? 'collapsed: trading is paused' : 'coherent, watching every coin'}</p></div>
      </div>

      {all.length > 0 && (
        <div className="tk-leads">
          <Leader label="Biggest" c={top} value={(c) => compact(c.marketCap)} />
          <Leader label="Newest" c={newest} value={(c) => ago(c.createdAt)} />
          <Leader label="Closest to graduation" c={closest} value={(c) => `${Math.round((c.progress || 0) * 100)}%`} />
        </div>
      )}

      <div className="tk-bar">
        <div className="tabs" role="tablist">
          {([['all', 'All'], ['live', 'On the curve'], ['soon', 'About to graduate'], ['grad', 'Graduated']] as [Filter, string][]).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} <i>{count(k)}</i></button>
          ))}
        </div>
        <div className="tk-tools">
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input className="search" placeholder="Search name, ticker or address" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {coins === null && <p className="muted" style={{ padding: 24 }}>Loading tokens…</p>}
      {!!list.length && <div className="tk-grid">{list.map((c, i) => <TokenCard key={c.mint} c={c} i={i} />)}</div>}
      {coins && !list.length && all.length > 0 && <div className="empty"><p>No coins match that.</p></div>}

      {coins && all.length === 0 && (
        <Reveal>
          <div className="tk-empty">
            <div>
              <h3>No coins <em>yet</em></h3>
              <p>The first launch will show up here within a minute. Until then, this is what a token looks like on Qpad.</p>
              <div className="hq-actions" style={{ marginTop: 18 }}>
                <Link to="/launch" className="btn primary">Be the first to launch</Link>
                <Link to="/coin/preview" className="text-link">Open the preview token page</Link>
              </div>
            </div>
            <TokenCard c={demoCoin()} sample />
          </div>
        </Reveal>
      )}
    </div>
  );
}
