// Canary illustrations and motion, cryptic terminal style: a neon caged canary, a 6-scene
// explainer film with typed terminal logs, decoding text, hex noise, count-ups and scroll reveals.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* Shared SVG defs: a wobbly "pen" filter whose noise seed flips 3x a second. */
export function InkDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <filter id="ink" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
    </svg>
  );
}

/* ── the canary ───────────────────────────────────────────── */
export function Bird({ alarm = false }: { alarm?: boolean }) {
  return (
    <g className={alarm ? 'bird alarm' : 'bird'}>
      <path className="tail" d="M62 150 L36 172 L46 152 L32 152 Z" />
      <ellipse className="body" cx="88" cy="140" rx="31" ry="24" />
      <path className="belly" d="M70 150 Q88 166 108 150" />
      <g className="head">
        <circle className="body" cx="114" cy="112" r="17" />
        {alarm
          ? <path className="beak" d="M128 106 L146 100 L132 112 L146 124 L128 118 Z" />
          : <path className="beak" d="M129 109 L144 115 L129 120 Z" />}
        <g className="eye"><circle cx="119" cy="108" r="2.8" /></g>
        <circle className="blush" cx="112" cy="118" r="3.4" />
        <path className="crest" d="M106 96 Q104 86 112 90 Q113 82 118 92" />
      </g>
      <path className="wing" d="M68 134 Q88 120 106 138 Q86 154 68 134 Z" />
      <path className="legs" d="M84 162 L82 177 M96 162 L98 177" />
      {alarm && <text className="bang" x="140" y="88">!</text>}
    </g>
  );
}

export function CagedCanary({ alarm = false, size = 220 }: { alarm?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 200 230" width={size} height={size * 1.15} className={alarm ? 'cage-svg alarm' : 'cage-svg'} aria-hidden>
      <g filter="url(#ink)">
        <path className="hook" d="M100 4 Q108 10 100 16 L100 26" />
        <path className="cage" d="M30 200 L30 96 Q30 26 100 26 Q170 26 170 96 L170 200" />
        {[48, 66, 84, 116, 134, 152].map((x) => (
          <path key={x} className="bar" d={`M${x} 200 L${x} ${Math.round(96 - Math.sqrt(Math.max(0, 70 * 70 - (x - 100) ** 2)) + 0)}`} />
        ))}
        <path className="bar" d="M100 200 L100 26" />
        <path className="cage" d="M30 96 L170 96" />
        <rect className="base" x="20" y="198" width="160" height="16" rx="4" />
        <path className="perch" d="M44 177 L156 177" />
        <Bird alarm={alarm} />
      </g>
      {!alarm && <g className="notes"><text x="146" y="90">♪</text><text x="160" y="70">♫</text><text x="150" y="52">♪</text></g>}
      {alarm && <g className="rings"><circle cx="100" cy="120" r="60" /><circle cx="100" cy="120" r="60" /></g>}
    </svg>
  );
}

/* ── cryptic text ─────────────────────────────────────────── */
const GLYPHS = '0123456789abcdef#%&@$<>/\\{}[]=+*ΔΣΞΨλ¥';
/** Text that decodes itself: random glyphs settle into the real characters left to right. */
export function Cipher({ text, ms = 900, delay = 0, className = '' }: { text: string; ms?: number; delay?: number; className?: string }) {
  const [out, setOut] = useState(() => (reducedMotion() ? text : text.replace(/\S/g, ' ')));
  useEffect(() => {
    if (reducedMotion()) { setOut(text); return; }
    let raf = 0; let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const k = Math.min(1, Math.max(0, (now - t0 - delay) / ms));
      const fixed = Math.floor(k * text.length);
      setOut(text.split('').map((c, i) => (i < fixed || c === ' ' ? c : now - t0 < delay ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(''));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, ms, delay]);
  return <span className={`cipher ${className}`} aria-label={text}>{out}</span>;
}

/** A line of hex that keeps mutating, for backgrounds and SVG labels. */
export function HexNoise({ n = 24, every = 140 }: { n?: number; every?: number }) {
  const gen = () => Array.from({ length: n }, () => '0123456789abcdef'[(Math.random() * 16) | 0]).join('');
  const [v, setV] = useState(gen);
  useEffect(() => { if (reducedMotion()) return; const t = setInterval(() => setV(gen()), every); return () => clearInterval(t); }, [n, every]);
  return <>{v}</>;
}

/** Faint drifting columns of hex behind the whole site, plus a lattice of dots and scanlines. */
export function Backdrop() {
  const cols = 14;
  return (
    <div className="backdrop" aria-hidden>
      <div className="lattice" />
      {Array.from({ length: cols }, (_, i) => (
        <pre key={i} className="hexcol" style={{ left: `${(i + 0.5) * (100 / cols)}%`, animationDuration: `${38 + (i * 7) % 23}s`, animationDelay: `-${(i * 5) % 30}s` }}>
          {Array.from({ length: 60 }, (_, j) => ((i * 977 + j * 131) % 65536).toString(16).padStart(4, '0')).join('\n')}
        </pre>
      ))}
      <div className="sweep" />
    </div>
  );
}

/* ── explainer film ───────────────────────────────────────── */
const D = (d: string, cls = 'ink', delay = 0) => <path className={`draw ${cls}`} d={d} pathLength={1} style={{ animationDelay: `${delay}ms` }} />;

function Terminal({ lines }: { lines: string[] }) {
  let at = 300;
  return (
    <div className="term">
      {lines.map((l, i) => {
        const d = at; at += l.length * 28 + 320;
        const cls = l.startsWith('!') ? 'bad' : l.startsWith('✓') ? 'ok' : '';
        return <div key={i} className={`tline ${cls}`} style={{ ['--n' as any]: l.length, animationDelay: `${d}ms` }}>{l}</div>;
      })}
      <span className="cursor-b" />
    </div>
  );
}

const SCENES: { title: string; caption: ReactNode; term: string[]; art: ReactNode }[] = [
  {
    title: 'Launch',
    caption: <>Anyone can launch a coin in a minute. It trades against <b>USDC</b>, not SOL, so a crypto crash only hits one side.</>,
    term: ['> launch $MEME --pair USDC', '  curve 4k → 40k mcap', '✓ live on raydium launchlab'],
    art: (
      <>
        <text className="hexbg" x="18" y="40"><HexNoise n={40} /></text>
        <text className="hexbg" x="18" y="250"><HexNoise n={40} every={170} /></text>
        <g className="pop" style={{ animationDelay: '100ms' }}>
          <path className="ink amber" d="M140 72 L194 103 L194 166 L140 197 L86 166 L86 103 Z" />
          <path className="ink thin" d="M140 90 L178 112 L178 157 L140 179 L102 157 L102 112 Z" />
          <text className="glyph-txt" x="140" y="143">$MEME</text>
        </g>
        {D('M206 135 L300 135', 'ink dashed', 700)}
        {D('M290 125 L302 135 L290 145', 'ink', 1100)}
        <g className="pop" style={{ animationDelay: '1200ms' }}>
          <rect className="ink acid" x="318" y="86" width="110" height="98" />
          <text className="glyph-txt acid-txt" x="373" y="143">USDC</text>
        </g>
        <text className="lbl" x="373" y="212">paired with dollars</text>
      </>
    ),
  },
  {
    title: 'No keys',
    caption: <>Every coin has <b>no mint key</b>, and its liquidity is <b>burned</b> when it graduates. There's no key for a hacker, or a quantum computer, to steal.</>,
    term: ['> mint_authority', '  null', '> lp_tokens', '  burned 100%', '✓ nothing to crack'],
    art: (
      <>
        <g className="dissolve">
          <circle className="ink amber" cx="120" cy="135" r="30" />
          <circle className="ink" cx="120" cy="135" r="10" />
          <path className="ink amber" d="M150 135 L250 135 M226 135 L226 156 M206 135 L206 150" />
        </g>
        {Array.from({ length: 22 }, (_, i) => (
          <rect key={i} className="bit" x={100 + (i * 37) % 160} y={110 + (i * 23) % 50} width="5" height="5" style={{ animationDelay: `${900 + i * 40}ms`, ['--dx' as any]: `${((i * 53) % 120) - 20}px`, ['--dy' as any]: `${((i * 41) % 140) - 90}px` }} />
        ))}
        <text className="lbl red-txt flick" x="180" y="232" style={{ animationDelay: '1600ms' }}>key = ∅</text>
        <g className="pop" style={{ animationDelay: '1400ms' }}>
          <path className="ink acid" d="M330 160 L330 120 Q330 90 370 90 Q410 90 410 120 L410 160" />
          <rect className="ink acid" x="310" y="160" width="120" height="66" />
          <text className="glyph-txt acid-txt" x="370" y="200">LP</text>
        </g>
        <text className="lbl" x="370" y="250">burned forever</text>
      </>
    ),
  },
  {
    title: 'Vault',
    caption: <>Buy into a <b>keyless vault</b>, like a disposable card. Sign something dodgy and there's nothing to drain. Sell, and the dollars can <b>only go home</b>.</>,
    term: ['> buy 25 USDC → vault', '✓ bag stored · no private key', '! drainer.transfer() → rejected', '✓ sell → home only'],
    art: (
      <>
        <g className="pop">
          <rect className="ink" x="40" y="70" width="130" height="130" />
          <circle className="ink amber" cx="105" cy="135" r="46" />
          <g className="spin-slow"><path className="ink" d="M105 135 L105 105 M105 135 L131 150 M105 135 L79 150" /></g>
          <circle className="fill-amber" cx="105" cy="135" r="6" />
        </g>
        <g className="drop-in"><circle className="ink amber" cx="105" cy="20" r="11" /><text className="mini-txt" x="105" y="25">$</text></g>
        {D('M176 135 L360 135', 'ink acid', 900)}
        {D('M348 124 L362 135 L348 146', 'ink acid', 1500)}
        <g className="pop" style={{ animationDelay: '1600ms' }}>
          <path className="ink acid" d="M372 150 L412 110 L452 150 L452 200 L372 200 Z" />
        </g>
        {D('M176 95 C 230 60, 260 50, 300 48', 'ink dashed red', 600)}
        <text className="lbl red-txt flick" x="330" y="44" style={{ animationDelay: '1300ms' }}>✗ drainer</text>
        <text className="lbl" x="105" y="232">vault</text>
        <text className="lbl acid-txt" x="412" y="232">home</text>
      </>
    ),
  },
  {
    title: 'The canary',
    caption: <>A <b>USDC bounty</b> sits in a wallet made from a public hash. <b>Nobody has its key</b>, not even us. Only a quantum computer could ever open it.</>,
    term: ['> sha512("CANARY/TRIPWIRE/v1/")', '  → DChDfNx…ztgoUZ', '> private_key', '  ∅ never existed'],
    art: (
      <>
        <g transform="translate(14 24) scale(1.02)"><g filter="url(#ink)">
          <path className="ink" d="M30 200 L30 96 Q30 26 100 26 Q170 26 170 96 L170 200" />
          <path className="ink thin" d="M65 200 L65 50 M100 200 L100 26 M135 200 L135 50" />
          <rect className="ink" x="20" y="198" width="160" height="14" />
          <path className="ink" d="M44 177 L156 177" />
          <Bird />
        </g></g>
        <text className="hexbg" x="230" y="70"><HexNoise n={22} every={90} /></text>
        <text className="hexbg" x="230" y="92"><HexNoise n={22} every={110} /></text>
        <text className="hexbg" x="230" y="114"><HexNoise n={22} every={130} /></text>
        {D('M240 140 L300 140', 'ink dashed', 600)}
        <g className="pop" style={{ animationDelay: '900ms' }}>
          <rect className="ink amber" x="310" y="120" width="140" height="80" />
          <text className="glyph-txt" x="380" y="170">$ bounty</text>
        </g>
        <text className="lbl red-txt" x="380" y="230">no key exists</text>
      </>
    ),
  },
  {
    title: 'Alarm',
    caption: <>If that wallet ever moves, quantum attacks are real. The <b>alarm rings</b> and trading <b>pauses</b>, so stolen coins can't be dumped here.</>,
    term: ['> watch tripwire', '  …', '! signature from DChDfNx…', '! ALARM · trading paused'],
    art: (
      <>
        <g className="pop">
          <rect className="ink cyan" x="30" y="95" width="100" height="100" />
          {[0, 1, 2, 3].map((i) => <path key={i} className="ink cyan" d={`M${44 + i * 24} 95 L${44 + i * 24} 81 M${44 + i * 24} 195 L${44 + i * 24} 209`} />)}
          <text className="glyph-txt cyan-txt" x="80" y="152">QPU</text>
        </g>
        {D('M140 145 L165 125 L160 152 L190 132 L182 162 L210 142', 'red thick', 500)}
        <g className="glitch-g" style={{ animationDelay: '1100ms' }}>
          <rect className="ink amber" x="222" y="95" width="100" height="100" />
          <circle className="ink amber" cx="272" cy="145" r="24" />
        </g>
        <g className="flash" style={{ animationDelay: '1500ms' }}>
          <text className="alarm-txt" x="405" y="120">ALARM</text>
          <rect className="fill-red" x="388" y="138" width="12" height="38" />
          <rect className="fill-red" x="408" y="138" width="12" height="38" />
        </g>
        <text className="lbl" x="80" y="240">quantum computer</text>
        <text className="lbl" x="272" y="240">bounty wallet</text>
        <text className="lbl red-txt" x="405" y="210">paused</text>
      </>
    ),
  },
  {
    title: 'Lifeboat',
    caption: <>Holders save a <b>12-word phrase</b> today. If the alarm ever rings, revealing it proves the coins are yours, even if a wallet key was cracked.</>,
    term: ['> commit sha256(wallet|12 words)', '✓ ticket saved on-chain', '> after alarm: reveal words', '✓ ownership proven'],
    art: (
      <>
        <g>
          {['ocean', 'tiger', 'apple', 'drift', 'lunar', 'mint'].map((w, i) => (
            <g key={w} className="pop" style={{ animationDelay: `${200 + i * 120}ms` }}>
              <rect className="ink thin" x={36 + (i % 3) * 66} y={70 + Math.floor(i / 3) * 40} width="58" height="28" />
              <text className="mini-txt" x={65 + (i % 3) * 66} y={89 + Math.floor(i / 3) * 40}>{w}</text>
            </g>
          ))}
        </g>
        {D('M250 105 L310 105', 'ink dashed', 1000)}
        <g className="pop" style={{ animationDelay: '1300ms' }}>
          <rect className="ink amber" x="320" y="72" width="130" height="66" />
          <text className="hexbg" x="330" y="100" style={{ fontSize: 12 }}><HexNoise n={16} every={120} /></text>
          <text className="mini-txt amber-txt" x="385" y="124">sha256</text>
        </g>
        <text className="lbl acid-txt flick" x="385" y="190" style={{ animationDelay: '1900ms' }}>✓ yours</text>
        <text className="lbl" x="135" y="190">12 words, on paper</text>
      </>
    ),
  },
];

export function ExplainerFilm() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const DUR = 7000;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setI((n) => (n + 1) % SCENES.length), DUR);
    return () => clearTimeout(t);
  }, [i, playing]);
  const s = SCENES[i];
  return (
    <div className="film sticker">
      <div className="film-body">
        <div>
          <div className="film-stage" key={i}>
            <span className="rec">● REC · scene_{String(i + 1).padStart(2, '0')}.svg</span>
            <svg viewBox="0 0 480 270" className="film-svg">{s.art}</svg>
          </div>
        </div>
        <div className="film-side">
          <div className="film-top">
            <span className="film-tag">{String(i + 1).padStart(2, '0')} / {String(SCENES.length).padStart(2, '0')} · <Cipher key={s.title} text={s.title.toUpperCase()} ms={500} /></span>
            <button className="film-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ pause' : '▶ play'}</button>
          </div>
          <p className="film-caption" key={`c${i}`}>{s.caption}</p>
          <Terminal key={`t${i}`} lines={s.term} />
          <div className="chapters">
            {SCENES.map((sc, n) => (
              <button key={sc.title} className={n === i ? 'on' : n < i ? 'done' : ''} onClick={() => setI(n)}>
                <span className="ch-title">{String(n + 1).padStart(2, '0')} {sc.title}</span>
                <span className="bar"><i key={`${i}-${playing}`} className={n === i && playing ? 'run' : ''} style={{ animationDuration: `${DUR}ms` }} /></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── reveal on scroll ─────────────────────────────────────── */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setIn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion() || !('IntersectionObserver' in window)) { setIn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${inView ? 'in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

/* ── animated number ──────────────────────────────────────── */
export function CountUp({ value, decimals = 2, prefix = '$' }: { value: number; decimals?: number; prefix?: string }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); from.current = value; return; }
    const start = performance.now(), a = from.current, dur = 1100;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      setShown(a + (value - a) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{prefix}{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
}

/* small logo mark */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="26 80 124 104" width={size} height={size * 0.84} aria-hidden className="mark">
      <g filter="url(#ink)"><Bird /></g>
    </svg>
  );
}

/* ── the vault ────────────────────────────────────────────── */
// A hand-drawn round safe door. `open` swings it ajar and shows the bags inside;
// `spin` turns the dial (used while a transaction is confirming); `drop` drops a coin in.
export function VaultDoor({ open = false, spin = false, drop = 0, size = 220, label }: { open?: boolean; spin?: boolean; drop?: number; size?: number; label?: string }) {
  return (
    <svg viewBox="0 0 240 240" width={size} height={size} className={`vault-svg${open ? ' open' : ''}${spin ? ' spin' : ''}`} aria-hidden>
      <g filter="url(#ink)">
        <rect className="v-body" x="14" y="14" width="212" height="212" rx="26" />
        <circle className="v-hole" cx="120" cy="120" r="84" />
        <g className="v-inside">
          <circle className="v-coin" cx="96" cy="150" r="17" /><circle className="v-coin" cx="132" cy="160" r="17" /><circle className="v-coin" cx="116" cy="134" r="17" />
          <text className="v-coin-txt" x="116" y="140">$</text>
        </g>
        <g className="v-door">
          <circle className="v-face" cx="120" cy="120" r="80" />
          <circle className="v-ring" cx="120" cy="120" r="62" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <circle key={a} className="v-bolt" cx={120 + 70 * Math.cos((a * Math.PI) / 180)} cy={120 + 70 * Math.sin((a * Math.PI) / 180)} r="4.5" />
          ))}
          <g className="v-dial">
            <circle className="v-dial-face" cx="120" cy="120" r="30" />
            {Array.from({ length: 12 }, (_, i) => i * 30).map((a) => (
              <path key={a} className="v-tick" d={`M${120 + 24 * Math.cos((a * Math.PI) / 180)} ${120 + 24 * Math.sin((a * Math.PI) / 180)} L${120 + 29 * Math.cos((a * Math.PI) / 180)} ${120 + 29 * Math.sin((a * Math.PI) / 180)}`} />
            ))}
            <path className="v-handle" d="M120 120 L120 96 M120 120 L141 132 M120 120 L99 132" />
            <circle className="v-knob" cx="120" cy="120" r="8" />
          </g>
          <path className="v-hinge" d="M38 96 L38 144" />
        </g>
        <path className="v-feet" d="M44 226 L44 234 M196 226 L196 234" />
      </g>
      {drop > 0 && (
        <g key={drop} className="v-drop">
          <circle className="v-coin" cx="120" cy="-10" r="15" />
          <text className="v-coin-txt" x="120" y="-4">$</text>
        </g>
      )}
      {label && <text className="v-label" x="120" y="236">{label}</text>}
    </svg>
  );
}

// "Where can my money go?" map: one solid road home, every other road crossed out.
export function RouteMap({ homeLabel = 'home' }: { homeLabel?: string }) {
  return (
    <svg viewBox="0 0 520 210" className="film-svg route-svg" aria-hidden>
      <g filter="url(#ink)">
        <rect className="fill-yellow ink" x="14" y="62" width="128" height="86" rx="14" />
        <circle className="ink" cx="78" cy="105" r="24" /><circle className="fill-ink" cx="78" cy="105" r="5" />
        <path className="draw ink" pathLength={1} d="M146 105 C 230 105, 300 105, 372 105" style={{ animationDelay: '200ms' }} />
        <path className="draw ink" pathLength={1} d="M360 94 L374 105 L360 116" style={{ animationDelay: '900ms' }} />
        <g className="pop" style={{ animationDelay: '1000ms' }}>
          <path className="fill-green ink" d="M384 116 L440 74 L496 116 L496 160 L384 160 Z" />
          <rect className="fill-paper ink" x="428" y="128" width="24" height="32" rx="3" />
        </g>
        <path className="draw ink dashed" pathLength={1} d="M146 80 C 200 40, 250 30, 300 28" style={{ animationDelay: '400ms' }} />
        <path className="draw ink dashed" pathLength={1} d="M146 130 C 200 170, 250 182, 300 184" style={{ animationDelay: '500ms' }} />
        <path className="draw red thick" pathLength={1} d="M270 14 L300 44 M300 14 L270 44" style={{ animationDelay: '1300ms' }} />
        <path className="draw red thick" pathLength={1} d="M270 170 L300 200 M300 170 L270 200" style={{ animationDelay: '1450ms' }} />
      </g>
      <text className="hand" x="78" y="182">your vault</text>
      <text className="hand" x="440" y="190">{homeLabel}</text>
      <text className="hand route-r" x="262" y="34">drainers</text>
      <text className="hand route-r" x="262" y="200">scam sites</text>
    </svg>
  );
}
