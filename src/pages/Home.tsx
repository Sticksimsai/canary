import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, compact, ago, short, usd, solscan, type Coin } from '../api';
import { CycleRing, Out, type Keeper } from './Bounty';
import { useCanary } from '../main';
import { CountUp, Reveal, Film, HowFlow, HowVideo, Cipher } from '../fx';

export function Progress({ value, big = false }: { value: number; big?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return <div className={big ? 'prog big' : 'prog'}><i style={{ width: `${pct}%` }} /></div>;
}

const Words = ({ text, start = 0 }: { text: string; start?: number }) => (
  <>{text.split(' ').map((w, i) => <span key={i} className="word" style={{ animationDelay: `${start + i * 70}ms` }}>{w}&nbsp;</span>)}</>
);

const SAFEGUARDS: [string, string, string, string][] = [
  ['pair', 'Pair', 'Priced in USDC', 'Coins trade against dollars, not SOL. When SOL dumps, your chart doesn’t dump with it.'],
  ['mint', 'Supply', 'No mint key', 'Supply is fixed at launch. Nobody can print more of your coin, so there is no key to steal.'],
  ['vault', 'Liquidity', 'Locked at graduation', 'At a $40K market cap the coin moves to Raydium and its liquidity is locked for good.'],
  ['qc', 'Alarm', 'Watched by the Qubit', 'A USDC bounty in a wallet with no key. Only a quantum computer could move it. If it moves, trading on Qpad pauses.'],
];

type Tab = 'new' | 'top' | 'soon' | 'grad';

// The project's own token. Shown in the hero so nobody has to hunt for the real contract address.
export const MAIN_TOKEN = '2nnimyEgFYKg5KpmYC548ifmBMaGpQF8piHcyh3CaB4J';
function MainToken() {
  const [coin, setCoin] = useState<Coin | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { api<Coin>(`/api/coins/${MAIN_TOKEN}`).then(setCoin).catch(() => {}); }, []);
  const copy = () => { navigator.clipboard?.writeText(MAIN_TOKEN); setCopied(true); setTimeout(() => setCopied(false), 1600); };
  return (
    <div className="ca-bar">
      <span className="ca-tag"><i className="pip" />{coin ? `$${coin.symbol}` : 'Qpad token'} · CA</span>
      <button className="ca-addr" onClick={copy} title="Copy contract address">
        <code className="long">{MAIN_TOKEN}</code><code className="short">{short(MAIN_TOKEN, 6)}</code>
        <em>{copied ? 'Copied' : 'Copy'}</em>
      </button>
      {coin
        ? <Link to={`/coin/${MAIN_TOKEN}`} className="ca-go">Trade {compact(coin.marketCap)} <Out /></Link>
        : <a href={solscan(MAIN_TOKEN, 'token')} target="_blank" rel="noreferrer" className="ca-go">Solscan <Out /></a>}
    </div>
  );
}

export default function Home() {
  const { state, coins, keeper } = useCanary();
  const k = keeper as unknown as Keeper | null; // the same /api/keeper payload, with cycle data
  const lastRun = k?.runs?.[0] || null;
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
        <Film name="hero" />
        <div className="hero-inner">
          <h1><Words text="The launchpad for the" /><em className="word" style={{ animationDelay: '280ms' }}><Cipher text="quantum" delay={500} /></em> <Words text="age" start={370} /></h1>
          <p className="lede">Launch a coin on Solana in one transaction. Every coin is paired with USDC, can never be minted again,
            and is watched by the Qubit: a bounty only a quantum computer could move.</p>
          <div className="hero-actions">
            <Link to="/launch" className="btn primary">Launch a coin</Link>
            <a href="#markets" className="text-link">See what’s trading</a>
            <a href="#how" className="text-link">Watch how it works</a>
            <a href="#disposable" className="text-link">Buy with a disposable wallet</a>
            <p className="side">Quantum fear can move markets long before quantum ever arrives. The Qubit gives everyone something to check instead of a headline.</p>
          </div>
          <MainToken />
        </div>
      </section>

      <div style={{ maxWidth: 'var(--max)', margin: '0 auto', padding: '0 24px' }}>
        <div className="statrow">
          <div><span>Qubit bounty</span><b><CountUp value={state?.bountyUsdc ?? 0} /></b><small>{state?.tripped ? 'collapsed: the bounty moved' : 'coherent, untouched'}</small></div>
          <div><span>Fed from fees</span><b><CountUp value={keeper?.fedTotal ?? 0} /></b><small>{keeper ? `${keeper.share}% of platform fees, every ${keeper.everyMinutes} min` : '…'}</small></div>
          <div><span>Coins launched</span><b><CountUp value={coins?.length ?? 0} decimals={0} prefix="" /></b><small>all paired with USDC</small></div>
          <div><span>USDC in curves</span><b><CountUp value={inCurves} decimals={0} /></b><small>across every live coin</small></div>
        </div>

        <div id="markets" className="section-head">
          <div><h2>Launches</h2><p>Every coin launched on Qpad, priced in USDC. <Link to="/tokens" className="text-link">Open the token dashboard</Link></p></div>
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
            <p>{q ? 'No coins match that search.' : tab === 'grad' ? 'No coins have graduated yet.' : state?.configKey ? 'No coins yet. Be the first to launch.' : 'Launches open very soon.'}</p>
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

        <section id="disposable" className="hd">
          <Reveal>
            <div className="hq-head">
              <div><span className="eyebrow">Disposable wallets</span><h2>Buy without <em>exposing</em> your wallet</h2></div>
              <p>Like a disposable card. Your main wallet sends plain USDC to a throwaway wallet made in your browser. The throwaway does the trading and holds the coins, so a bad coin cannot reach the rest of what you own.</p>
            </div>
            <div className="hd-top">
              <HowVideo name="disposable" />
              <div className="hd-side">
                <ol className="hq-list">
                  <li><span>01</span><div><b>Your wallet sends USDC</b><p>One plain transfer. It is the only thing your main wallet ever signs.</p></div></li>
                  <li><span>02</span><div><b>The throwaway buys</b><p>It signs the trade itself, with nothing more to approve, and keeps the coins.</p></div></li>
                  <li><span>03</span><div><b>Withdraw, then bin it</b><p>Send USDC or coins back whenever you like and start fresh next time.</p></div></li>
                </ol>
                <div className="hq-actions">
                  <Link to="/wallets" className="btn primary">Create a disposable wallet</Link>
                  <Link to="/docs#disposable" className="text-link">Read how it works</Link>
                </div>
              </div>
            </div>
            <div className="hd-facts">
              <div className="qcard"><div className="qmid">1</div><p>signature from your main wallet per buy, and it is a plain transfer.</p></div>
              <div className="qcard"><div className="qmid">0</div><p>keys held by Qpad. The wallet is made and kept in your browser.</p></div>
              <div className="qcard"><div className="qmid">Capped</div><p>risk. The most a bad coin can touch is what you loaded.</p></div>
            </div>
          </Reveal>
        </section>

        <section id="qubit" className="hq">
          <Reveal>
            <div className="hq-head">
              <div><span className="eyebrow">The Qubit</span><h2>A bounty <em>no key can move</em></h2></div>
              <p>Every coin on Qpad is watched by one wallet. It holds USDC and has no key, so only a quantum computer could ever spend it. While it sits still, nobody has broken the keys. If it moves, everyone knows at once.</p>
            </div>
            <div className="hq-top">
              <Link to="/qubit" className={state?.tripped ? 'hq-film alarm' : 'hq-film'}>
                <Film name="qubit" />
                <div className="hq-live">
                  <span className="qk">Live bounty</span>
                  <div className="qbig"><CountUp value={state?.bountyUsdc ?? 0} /> <small>USDC</small></div>
                  <div className={state?.tripped ? 'hq-state bad' : 'hq-state'}><i className="pip" />{state?.tripped ? 'Collapsed: the bounty moved' : 'Coherent: the bounty has not moved'}<span>· checked {state?.bountyUpdatedAt ? ago(state.bountyUpdatedAt) : '…'}</span></div>
                </div>
              </Link>
              <div className="qcard qring"><CycleRing keeper={k} paused={!!state?.tripped} /></div>
            </div>
            <div className="hq-row">
              <div className="qcard"><span className="qk">Fed from fees</span><div className="qmid">{usd(k?.fedTotal ?? 0, 2)}</div><p>{k?.share ?? 20}% of every platform fee goes in, every {k?.everyMinutes ?? 15} minutes.</p></div>
              <div className="qcard"><span className="qk">Last cycle</span><div className="qmid">{lastRun ? `+${usd(lastRun.fed, 2)}` : 'Waiting'}</div>
                {lastRun ? <div className="qlinks"><span className="muted small">{ago(lastRun.at)}</span><a href={solscan(lastRun.splitTx, 'tx')} target="_blank" rel="noreferrer">Solscan <Out /></a></div> : <p>Runs once {usd(k?.minUsdc ?? 5)} of fees has built up.</p>}</div>
              <div className="qcard"><span className="qk">Bounty wallet</span><div className="qmid hq-addr">{state ? short(state.tripwire, 5) : '…'}</div>
                {state && <div className="qlinks"><span className="muted small">No key exists</span><a href={solscan(state.tripwireAta)} target="_blank" rel="noreferrer">Solscan <Out /></a></div>}</div>
            </div>
          </Reveal>
          <Reveal>
            <div className="hq-cols">
              <div>
                <h3>How it <em>works</em></h3>
                <ol className="hq-list">
                  <li><span>01</span><div><b>A wallet made without a key</b><p>Its address comes from a public phrase, not from a secret. Anyone can re-run the maths and get the same address.</p></div></li>
                  <li><span>02</span><div><b>Real money sits inside</b><p>USDC, topped up from trading fees every {k?.everyMinutes ?? 15} minutes. The bigger it gets, the more worth taking.</p></div></li>
                  <li><span>03</span><div><b>Only quantum could take it</b><p>Spending it means working out a key from an address. That is the one thing a strong quantum computer is expected to do.</p></div></li>
                  <li><span>04</span><div><b>If it moves, Qpad pauses</b><p>Launches and trading stop within a minute, before anyone can be picked off one wallet at a time.</p></div></li>
                </ol>
              </div>
              <div>
                <h3>Why it <em>matters</em></h3>
                <ol className="hq-list">
                  <li><span>A</span><div><b>Fear arrives before quantum does</b><p>One headline can sink a market years early. The Qubit replaces rumour with something anyone can check in ten seconds.</p></div></li>
                  <li><span>B</span><div><b>The first theft would be quiet</b><p>Whoever breaks keys first has every reason to hide it. A public bounty gives them a reason to show their hand.</p></div></li>
                  <li><span>C</span><div><b>You get the warning first</b><p>Every Solana wallet uses the same kind of key. When the Qubit goes, that is the signal to act, here and everywhere else.</p></div></li>
                  <li><span>D</span><div><b>Nothing to trust</b><p>No team, no oracle, no vote. The wallet, its balance and every feed are on-chain.</p></div></li>
                </ol>
              </div>
            </div>
            <div className="hq-actions">
              <Link to="/qubit" className="btn primary">Open the Qubit</Link>
              <Link to="/docs#verify" className="text-link">Verify it yourself</Link>
              <Link to="/entangle" className="text-link">Entangle your wallet</Link>
            </div>
          </Reveal>
        </section>

        <div id="how" className="section-head"><div><h2>How <em>Qpad</em> works</h2><p>28 seconds. Five things every coin gets.</p></div></div>
        <Reveal><HowVideo /></Reveal>
        <div style={{ marginTop: 34 }}><Reveal><HowFlow /></Reveal></div>

        <div className="section-head"><div><h2>Every coin, by default</h2><p>No settings to get wrong.</p></div></div>
        <div className="trio">
          {SAFEGUARDS.map(([ic, k, t, d], i) => (
            <Reveal key={t} delay={i * 90}>
              <div className="card sticker lift"><img src={`/art/${ic}.jpg`} alt="" loading="lazy" /><div className="kicker">{k}</div><b>{t}</b><p>{d}</p></div>
            </Reveal>
          ))}
        </div>

        <div className="section-head"><div><h2>Questions</h2></div><Link to="/docs" className="text-link">Read the docs</Link></div>
        <div className="faq">
          {[
            ['Is this real quantum protection?', 'It protects what a launchpad controls: no mint keys, liquidity locked at graduation, and USDC pairs. Your own wallet still uses normal Solana keys. The Qubit is an early warning, not a force field.'],
            ['Who controls the bounty wallet?', 'Nobody. Its address was made by hashing a public phrase, so no private key was ever created. Anyone can rerun the math; the docs show how.'],
            ['How does the bounty grow?', `Every ${keeper?.everyMinutes ?? 15} minutes a keeper claims Qpad's platform fees and sends ${keeper?.share ?? 20}% of them to the bounty, automatically and on-chain.`],
            ['What happens if the Qubit collapses?', 'Launching and trading on Qpad pause, so stolen coins can’t be dumped into USDC here. Holders who entangled their wallet can prove it was theirs first.'],
            ['What does it cost?', 'Launching is free apart from Solana network fees. Each trade on the curve pays 0.5% to the coin’s creator, 0.75% to Qpad and Raydium’s own 0.25%.'],
          ].map(([qq, a]) => (
            <details key={qq}><summary>{qq}</summary><p>{a}</p></details>
          ))}
        </div>
      </div>
    </>
  );
}
