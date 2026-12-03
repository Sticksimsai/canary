import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, Coin, usd, ago } from '../api';
import { useCanary } from '../main';

export default function Home() {
  const { state } = useCanary();
  const [coins, setCoins] = useState<Coin[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const load = () => api<Coin[]>('/api/coins').then(setCoins).catch(() => setCoins([]));
    load(); const t = setInterval(load, 15_000); return () => clearInterval(t);
  }, []);
  const shown = (coins || []).filter((c) => !q || `${c.name} ${c.symbol} ${c.mint}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1>Launch coins that can't be<br />rugged by a quantum computer.</h1>
          <p className="lede">Every coin pairs with USDC, has no mint key and permanently locked liquidity. A wallet nobody owns
            guards the whole platform. If it ever gets emptied, quantum is real and the alarm goes off.</p>
          <div className="row">
            <Link to="/launch" className="btn primary">Launch a coin</Link>
            <Link to="/bounty" className="btn">How the tripwire works</Link>
          </div>
        </div>
        <Link to="/bounty" className="bounty-card">
          <div className="label">Quantum bounty</div>
          <div className="bounty-num">{usd(state?.bountyUsdc, 2)}</div>
          <div className="muted small">USDC in a wallet with no private key</div>
          <div className={state?.tripped ? 'status bad' : 'status ok'}>{state?.tripped ? 'TRIPPED' : 'ARMED'}</div>
        </Link>
      </section>

      <section className="steps">
        <div><b>1 · Tripwire</b><p>A Solana address made from public random numbers. No one has its key. It holds a growing USDC bounty.</p></div>
        <div><b>2 · Circuit breaker</b><p>If the tripwire is ever signed for, the alarm trips and trading on every Canary coin pauses.</p></div>
        <div><b>3 · Lifeboat</b><p>Holders register a secret phrase now. Only its hash goes on-chain, which stays safe from quantum attacks.</p></div>
      </section>

      <div className="list-head">
        <h2>Coins</h2>
        <input className="search" placeholder="Search name, ticker or mint" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {coins === null && <p className="muted">Loading…</p>}
      {coins && !shown.length && (
        <div className="empty">
          {state?.configKey ? <>No coins yet. <Link to="/launch">Be the first to launch.</Link></> : <>Launches open shortly.</>}
        </div>
      )}
      <div className="grid">
        {shown.map((c) => (
          <Link key={c.mint} to={`/coin/${c.mint}`} className="coin-card">
            <img src={c.image} alt="" loading="lazy" />
            <div className="coin-body">
              <div className="coin-title"><b>{c.name}</b> <span className="tick">${c.symbol}</span></div>
              <div className="muted small">{ago(c.createdAt)}</div>
              <div className="mc">MC {usd(c.marketCap)}</div>
              <div className="bar"><i style={{ width: `${Math.round((c.migrated ? 1 : c.progress || 0) * 100)}%` }} /></div>
              <div className="badges"><span>USDC</span><span>no mint key</span><span>LP locked</span>{c.migrated && <span className="grad">graduated</span>}</div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
