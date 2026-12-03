import { useEffect, useRef, useState } from 'react';
import { startSinging, stopSinging, squawk } from '../sound';
import { Link } from 'react-router-dom';
import { api, Coin, usd, ago } from '../api';
import { useCanary } from '../main';
import { CagedCanary, CountUp, Reveal, Icon } from '../fx';

export function Progress({ value, big = false }: { value: number; big?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return <div className={big ? 'prog big' : 'prog'}><i style={{ width: `${pct}%` }} /></div>;
}

export function AlarmCard({ compact = false }: { compact?: boolean }) {
  const { state } = useCanary();
  const tripped = !!state?.tripped;
  const [on, setOn] = useState(false);
  useEffect(() => () => stopSinging(), []);
  useEffect(() => {
    const off = () => { stopSinging(); setOn(false); };
    window.addEventListener('canary-quiet', off);
    return () => window.removeEventListener('canary-quiet', off);
  }, []);
  function toggle() {
    if (tripped) { squawk(); return; }
    if (on) { stopSinging(); setOn(false); } else { startSinging(); setOn(true); }
  }
  return (
    <div className="alarm-card sticker">
      <span className="tag">LIVE QUANTUM ALARM</span>
      <button className={on ? 'cage-btn on' : 'cage-btn'} onClick={toggle} aria-label={on ? 'Stop the canary singing' : 'Hear the canary sing'}>
        <CagedCanary alarm={tripped} size={compact ? 150 : 190} />
      </button>
      <div className="bounty"><CountUp value={state?.bountyUsdc ?? 0} /> <small>USDC bounty</small></div>
      <div className={tripped ? 'state bad' : 'state'}><i className="pip" />{tripped ? 'Alarm: quantum attack detected' : 'Singing · all clear'}</div>
      {!compact && <div className="cap">Held in a wallet nobody has the key to. If it ever moves, we all know. <Link to="/canary">How it works →</Link></div>}
    </div>
  );
}

export function ExplainerVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {}); else v.pause();
    }, { threshold: 0.4 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  function soundOn() {
    const v = ref.current; if (!v) return;
    window.dispatchEvent(new Event('canary-quiet'));
    v.muted = false; v.currentTime = 0; v.play().catch(() => {}); setMuted(false);
  }
  return (
    <div className="film-video sticker">
      <video ref={ref} src="/video/canary-explainer.mp4" poster="/video/canary-explainer.jpg" muted loop playsInline preload="auto" controls={!muted}
        onVolumeChange={(e) => setMuted((e.target as HTMLVideoElement).muted)} />
      {muted && <button className="sound-btn" onClick={soundOn}>Play with sound</button>}
    </div>
  );
}

const PROMISES = [
  ['usdc', 'Paired with USDC', 'Coins trade against dollars, not SOL. A market crash only hits one side.'],
  ['nokey', 'No mint key', 'Nobody can print more of your coin. Ever. There is no key to steal.'],
  ['lock', 'Liquidity locked forever', 'When a coin graduates, its pool is locked permanently. No rugs.'],
  ['bird', 'Watched by the canary', 'If quantum computers ever break crypto keys, trading pauses here first.'],
];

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
        <div>
          <span className="eyebrow">the canary in the crypto coal mine</span>
          <h1>Launch memecoins that a <span className="squiggle">quantum computer<svg viewBox="0 0 300 16" preserveAspectRatio="none"><path pathLength={1} d="M2 10 Q 20 2 40 9 T 80 9 T 120 9 T 160 9 T 200 9 T 240 9 T 298 8" /></svg></span> can't rug.</h1>
          <p className="lede">Quantum computers may one day crack crypto wallets. Qanary coins are built so there's nothing to crack,
            and a live alarm tells everyone the moment it happens.</p>
          <div className="row">
            <Link to="/launch" className="btn primary">Launch a coin →</Link>
            <a href="#how" className="btn">Watch how it works</a>
          </div>
        </div>
        <AlarmCard />
      </section>

      <div id="how" className="section-head">
        <div><h2>How it works</h2><p>38 seconds. Turn the sound on to hear the canary.</p></div>
      </div>
      <ExplainerVideo />

      <div className="section-head"><div><h2>Every coin, by default</h2><p>No settings to get wrong.</p></div></div>
      <div className="promise">
        {PROMISES.map(([ic, t, d], i) => (
          <Reveal key={t} delay={i * 80}><div className="sticker lift promise-card"><Icon name={ic as any} /><b>{t}</b><p>{d}</p></div></Reveal>
        ))}
      </div>

      <div className="section-head">
        <div><h2>Coins</h2><p>Newest first. Prices in USDC.</p></div>
        <input className="search" placeholder="Search name or ticker" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {coins === null && <p className="muted">Loading coins…</p>}
      {coins && !shown.length && (
        <div className="empty sticker">
          <CagedCanary size={110} />
          <p>{q ? 'No coins match that search.' : state?.configKey ? 'No coins yet. The canary is waiting for the first one.' : 'Launches open very soon.'}</p>
          {state?.configKey && !q && <Link to="/launch" className="btn primary">Launch the first coin</Link>}
        </div>
      )}
      <div className="grid">
        {shown.map((c, i) => (
          <Reveal key={c.mint} delay={Math.min(i, 8) * 40}>
            <Link to={`/coin/${c.mint}`} className="coin-row">
              <div className="coin-thumb">{c.image ? <img src={c.image} alt="" loading="lazy" /> : <span className="thumb-letter">{(c.symbol || "?")[0]}</span>}</div>
              <div className="coin-info">
                <div className="by">created by <span className="mono">{c.creator.slice(0, 4)}…{c.creator.slice(-4)}</span> · {ago(c.createdAt)}</div>
                <div className="mcap">market cap: {usd(c.marketCap)}{c.migrated && <span className="grad-tag">graduated</span>}</div>
                <div className="nm"><b>{c.name}</b> <span className="mono">(${c.symbol})</span></div>
                {c.description && <p className="desc">{c.description}</p>}
                <Progress value={c.migrated ? 1 : c.progress || 0} />
              </div>
            </Link>
          </Reveal>
        ))}
      </div>

      <div className="section-head"><div><h2>Questions</h2></div></div>
      <div className="faq">
        {[
          ['Is this real quantum protection?', 'It protects the parts we control: no mint keys, locked liquidity, and USDC pairs. Your own wallet still uses normal Solana keys. The canary is an early warning, not a force field.'],
          ['Who controls the bounty wallet?', 'Nobody. Its address was generated from a public phrase, so no private key was ever created. Anyone can check this on the canary page.'],
          ['What happens if the alarm rings?', 'Launching and trading on Qanary pause, so stolen coins can’t be dumped into USDC here. Holders then use their lifeboat phrase to prove what’s theirs.'],
          ['What does it cost?', 'Launching is free apart from Solana network fees. Each trade on the curve pays 0.5% to the coin’s creator and 0.75% to Qanary (part of which grows the bounty), plus Raydium’s own small trading fee. Everything is priced in USDC.'],
        ].map(([qq, a]) => (
          <details key={qq} className="sticker"><summary>{qq}</summary><p>{a}</p></details>
        ))}
      </div>
    </>
  );
}
