import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, Coin, usd, ago } from '../api';
import { useCanary } from '../main';
import { QuantumField, Orbitals, BootText, CountUp, Reveal, Collapse } from '../fx';

export function Blocks({ value, n = 20, big = false }: { value: number; n?: number; big?: boolean }) {
  const on = Math.round(Math.max(0, Math.min(1, value)) * n);
  return (
    <div className={big ? 'blocks big' : 'blocks'}>
      {Array.from({ length: n }, (_, i) => <i key={i} className={i < on ? (i === on - 1 && on < n ? 'on edge' : 'on') : ''} />)}
    </div>
  );
}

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
      <section className="hero card">
        <QuantumField />
        <div>
          <div className="kicker"><i className="led" style={{ color: 'var(--cyan)' }} /> post-quantum launchpad · solana</div>
          <h1><BootText text="Coins a quantum computer" /><br /><em><BootText text="can't rug." start={700} /></em></h1>
          <p className="lede">Every coin pairs with USDC, has no mint key and permanently locked liquidity.
            A wallet nobody owns guards the platform. If it ever moves, quantum is real and the alarm goes off.</p>
          <div className="row">
            <Link to="/launch" className="btn primary">Launch a coin</Link>
            <Link to="/bounty" className="btn">See the tripwire</Link>
          </div>
        </div>
        <Link to="/bounty" className="bounty-card card">
          <Orbitals size={170} alarm={state?.tripped} />
          <div className="label">Quantum bounty · USDC</div>
          <div className="bounty-num"><CountUp value={state?.bountyUsdc ?? 0} /></div>
          <div className="muted small">held by an address with no private key</div>
          <span className={state?.tripped ? 'ket bad' : 'ket ok'}>|ψ⟩ = |{state?.tripped ? 'TRIPPED' : 'ARMED'}⟩</span>
        </Link>
      </section>

      <section className="steps">
        {[
          ['01', 'Tripwire', 'An address made from public random numbers. Nobody has its key. It holds a growing USDC bounty.', '⟨ψ|'],
          ['02', 'Circuit breaker', 'If the tripwire is ever signed for, the alarm trips and trading on every Canary coin pauses.', '⊘'],
          ['03', 'Lifeboat', 'Register a secret phrase now. Only its hash goes on-chain, and hashes stay quantum-safe.', '⛵'],
        ].map(([n, t, d, ico], i) => (
          <Reveal key={n} delay={i * 90}>
            <div className="step card lift"><span className="ico">{ico}</span><span className="num-badge">{n}</span><b>{t}</b><p>{d}</p></div>
          </Reveal>
        ))}
      </section>

      <div className="list-head">
        <h2><Collapse text="Live coins" /></h2>
        <input className="search" placeholder="search name, ticker or mint" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {coins === null && <p className="muted">measuring…</p>}
      {coins && !shown.length && (
        <div className="empty card">
          <Orbitals size={120} />
          {state?.configKey ? <>No coins yet. <Link to="/launch">Be the first to launch.</Link></> : <>Launches open shortly.</>}
        </div>
      )}
      <div className="grid">
        {shown.map((c, i) => (
          <Reveal key={c.mint} delay={Math.min(i, 8) * 50}>
            <Link to={`/coin/${c.mint}`} className="coin-card card lift">
              <div className="thumb"><img src={c.image} alt="" loading="lazy" /></div>
              <div className="coin-body">
                <div className="coin-title">{c.name} <span className="tick">${c.symbol}</span></div>
                <div className="muted small">{ago(c.createdAt)}</div>
                <div className="mc">MC {usd(c.marketCap)}</div>
                <Blocks value={c.migrated ? 1 : c.progress || 0} />
                <div className="badges"><span>USDC</span><span>no mint key</span><span>LP locked</span>{c.migrated && <span className="grad">graduated</span>}</div>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </>
  );
}
