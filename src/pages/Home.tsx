import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { compact, ago, short } from '../api';
import { useCanary } from '../main';
import { CagedCanary, CountUp, Reveal, Icon, QuantumField, HowFlow } from '../fx';

export function Progress({ value, big = false }: { value: number; big?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return <div className={big ? 'prog big' : 'prog'}><i style={{ width: `${pct}%` }} /></div>;
}

const Words = ({ text, start = 0 }: { text: string; start?: number }) => (
  <>{text.split(' ').map((w, i) => <span key={i} className="word" style={{ animationDelay: `${start + i * 70}ms` }}>{w}&nbsp;</span>)}</>
);

const SAFEGUARDS: [Parameters<typeof Icon>[0]['name'], string, string, string][] = [
  ['usdc', 'Pair', 'Priced in USDC', 'Coins trade against dollars, not SOL. When SOL dumps, your chart doesn’t dump with it.'],
  ['nokey', 'Supply', 'No mint key', 'Supply is fixed at launch. Nobody can print more of your coin, so there is no key to steal.'],
  ['lock', 'Liquidity', 'Locked at graduation', 'At a $40K market cap the coin moves to Raydium and its liquidity is locked for good.'],
  ['bird', 'Alarm', 'Watched by the canary', 'A USDC bounty nobody holds the key to. If it ever moves, trading on Qpad pauses.'],
];

type Tab = 'new' | 'top' | 'soon' | 'grad';

export default function Home() {
  const { state, coins, keeper } = useCanary();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('new');
  const list = useMemo(() => {
    let l = (coins || []).filter((c) => !q || `${c.name} ${c.symbol} ${c.mint}`.toLowerCase().includes(q.toLowerCase()));
    if (tab === 'new') l = [...l].sort((a, b) => b.createdAt - a.createdAt);
    if (tab === 'top') l = [...l].sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0));
    if (tab === 'soon') l = l.filter((c) => !c.migrated).sort((a, b) => (b.progress || 0) - (a.progress || 0));
    if (tab === 'grad') l = l.filter((c) => c.migrated);
    return l;
  }, [coins, q, tab]);
  const inCurves = (coins || []).reduce((s, c) => s + (c.raised || 0), 0);

  return (
    <>
      <section className="hero">
        <QuantumField />
        <div className="hero-inner">
          <h1><Words text="Memecoins with a" /><em className="word" style={{ animationDelay: '210ms' }}>quantum</em> <Words text="alarm" start={300} /></h1>
          <p className="lede">Launch a coin on Solana in one transaction. Every coin is paired with USDC, can never be minted again,
            and is watched by the canary: a bounty only a quantum computer could open.</p>
          <div className="hero-actions">
            <Link to="/launch" className="btn primary">Launch a coin</Link>
            <a href="#markets" className="text-link">See what’s trading</a>
            <Link to="/docs" className="text-link">How Qpad works</Link>
            <p className="side">Quantum fear can move markets long before quantum ever arrives. The canary gives everyone something to check instead of a headline.</p>
          </div>
        </div>
      </section>

      <div style={{ maxWidth: 'var(--max)', margin: '0 auto', padding: '0 24px' }}>
        <div className="statrow">
          <div><span>Canary bounty</span><b><CountUp value={state?.bountyUsdc ?? 0} /></b><small>{state?.tripped ? 'the bounty moved' : 'untouched'}</small></div>
          <div><span>Fed from fees</span><b><CountUp value={keeper?.fedTotal ?? 0} /></b><small>{keeper ? `${keeper.share}% of platform fees, every ${keeper.everyMinutes} min` : '…'}</small></div>
          <div><span>Coins launched</span><b><CountUp value={coins?.length ?? 0} decimals={0} prefix="" /></b><small>all paired with USDC</small></div>
          <div><span>USDC in curves</span><b><CountUp value={inCurves} decimals={0} /></b><small>across every live coin</small></div>
        </div>

        <Link to="/canary" className="promo">
          <span className="promo-icon"><Icon name="bird" size={30} /></span>
          <div><h3>Meet the canary, <em>a bounty no key can open</em></h3><p>If it ever moves, quantum has arrived, and everyone can see it.</p></div>
          <div className="row" style={{ gap: 26 }}><CagedCanary size={110} alarm={!!state?.tripped} /><span className="btn">See the canary →</span></div>
        </Link>

        <div id="markets" className="section-head">
          <div><h2>Markets</h2><p>Every coin launched under Qpad, priced in USDC.</p></div>
          <input className="search" placeholder="Search name, ticker or address" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="tabs" role="tablist">
          {([['new', 'New'], ['top', 'Top'], ['soon', 'About to graduate'], ['grad', 'Graduated']] as [Tab, string][]).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        {coins === null && <p className="muted" style={{ padding: 24 }}>Loading markets…</p>}
        {coins && !list.length && (
          <div className="empty">
            <p>{q ? 'No coins match that search.' : tab === 'grad' ? 'No coins have graduated yet.' : state?.configKey ? 'No coins yet. The canary is waiting for the first one.' : 'Launches open very soon.'}</p>
            {state?.configKey && !q && tab !== 'grad' && <Link to="/launch" className="btn primary">Launch a coin</Link>}
          </div>
        )}
        {!!list.length && (
          <table className="markets">
            <thead><tr><th>#</th><th>Token</th><th className="r">Market cap</th><th className="hide-sm">Graduation</th><th className="hide-sm">Creator</th></tr></thead>
            <tbody>
              {list.map((c, i) => (
                <tr key={c.mint} onClick={() => nav(`/coin/${c.mint}`)} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                  <td className="rank">{i + 1}</td>
                  <td>
                    <Link to={`/coin/${c.mint}`} className="tok" onClick={(e) => e.stopPropagation()}>
                      {c.image ? <img src={c.image} alt="" loading="lazy" /> : <span className="thumb-letter">{(c.symbol || '?')[0]}</span>}
                      <div style={{ minWidth: 0 }}>
                        <div className="t1">{c.name} <span>{c.symbol}</span></div>
                        <div className="t2">{ago(c.createdAt)}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="r">{compact(c.marketCap)}</td>
                  <td className="hide-sm" style={{ width: 190 }}>
                    {c.migrated ? <span className="grad-tag">Graduated</span> : <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><Progress value={c.progress || 0} /><span className="muted small">{Math.round((c.progress || 0) * 100)}%</span></div>}
                  </td>
                  <td className="hide-sm mono muted">{short(c.creator)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="section-head"><div><h2>How a coin <em>lives</em> on Qpad</h2><p>Four stages, the same for every coin.</p></div></div>
        <Reveal><HowFlow /></Reveal>

        <div className="section-head"><div><h2>Every coin, by default</h2><p>No settings to get wrong.</p></div></div>
        <div className="trio">
          {SAFEGUARDS.map(([ic, k, t, d], i) => (
            <Reveal key={t} delay={i * 90}>
              <div className="card sticker lift"><Icon name={ic} /><div className="kicker">{k}</div><b>{t}</b><p>{d}</p></div>
            </Reveal>
          ))}
        </div>

        <div className="section-head"><div><h2>Questions</h2></div><Link to="/docs" className="text-link">Read the docs</Link></div>
        <div className="faq">
          {[
            ['Is this real quantum protection?', 'It protects what a launchpad controls: no mint keys, liquidity locked at graduation, and USDC pairs. Your own wallet still uses normal Solana keys. The canary is an early warning, not a force field.'],
            ['Who controls the bounty wallet?', 'Nobody. Its address was made by hashing a public phrase, so no private key was ever created. Anyone can rerun the math; the docs show how.'],
            ['How does the bounty grow?', `Every ${keeper?.everyMinutes ?? 15} minutes a keeper claims Qpad's platform fees and sends ${keeper?.share ?? 20}% of them to the bounty, automatically and on-chain.`],
            ['What happens if the alarm rings?', 'Launching and trading on Qpad pause, so stolen coins can’t be dumped into USDC here. Holders who saved a lifeboat phrase can prove their wallet was theirs first.'],
            ['What does it cost?', 'Launching is free apart from Solana network fees. Each trade on the curve pays 0.5% to the coin’s creator, 0.75% to Qpad and Raydium’s own 0.25%.'],
          ].map(([qq, a]) => (
            <details key={qq}><summary>{qq}</summary><p>{a}</p></details>
          ))}
        </div>
      </div>
    </>
  );
}
