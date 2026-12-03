// Canary illustrations and motion: a hand-drawn caged canary, a 5-scene explainer film,
// count-up numbers and scroll reveals. Lines "boil" slightly like hand-drawn animation.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* Shared SVG defs: a wobbly "pen" filter whose noise seed flips 3x a second. */
export function InkDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <filter id="ink" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="2" result="n">
            <animate attributeName="seed" values="2;5;8" dur="0.45s" calcMode="discrete" repeatCount="indefinite" />
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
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

/* ── explainer film ───────────────────────────────────────── */
const D = (d: string, cls = 'ink', delay = 0) => <path className={`draw ${cls}`} d={d} pathLength={1} style={{ animationDelay: `${delay}ms` }} />;

const SCENES: { title: string; caption: ReactNode; art: ReactNode }[] = [
  {
    title: 'Launch',
    caption: <>Anyone can launch a coin in a minute. It trades against <b>USDC</b>, not SOL, so a crypto crash only hits one side.</>,
    art: (
      <>
        <g className="pop" style={{ animationDelay: '100ms' }}>
          <circle className="fill-yellow ink" cx="140" cy="135" r="62" />
          <circle className="ink thin" cx="140" cy="135" r="48" />
          <text className="coin-txt" x="140" y="146">$MEME</text>
        </g>
        {D('M215 135 C 250 110, 270 110, 300 128', 'ink dashed', 700)}
        {D('M292 118 L304 129 L290 138', 'ink', 1200)}
        <g className="pop" style={{ animationDelay: '1300ms' }}>
          <path className="fill-paper ink" d="M318 92 L318 196 Q318 210 332 210 L408 210 Q422 210 422 196 L422 92" />
          <path className="ink" d="M310 92 L430 92" />
          <text className="label-txt" x="370" y="160">USDC</text>
          <rect className="fill-green ink" x="334" y="176" width="72" height="12" rx="3" />
        </g>
        <text className="hand" x="370" y="250">paired with dollars</text>
      </>
    ),
  },
  {
    title: 'Locked',
    caption: <>Every coin has <b>no mint key</b> and its liquidity is <b>locked forever</b>. There's no key for a hacker, or a quantum computer, to steal.</>,
    art: (
      <>
        {D('M70 135 a28 28 0 1 0 56 0 a28 28 0 1 0 -56 0', 'ink', 100)}
        {D('M126 135 L210 135 M190 135 L190 152 M175 135 L175 148', 'ink', 500)}
        {D('M60 80 L220 190', 'red thick', 1200)}
        {D('M220 80 L60 190', 'red thick', 1450)}
        <text className="hand" x="140" y="236">mint key: none</text>
        <path className="shackle ink" d="M320 120 L320 92 Q320 58 360 58 Q400 58 400 92 L400 120" />
        <rect className="fill-yellow ink" x="296" y="118" width="128" height="96" rx="10" />
        <circle className="fill-ink" cx="360" cy="158" r="9" />
        <path className="ink" d="M360 164 L360 186" />
        <text className="hand" x="360" y="248">LP locked forever</text>
      </>
    ),
  },
  {
    title: 'The canary',
    caption: <>Our canary guards a <b>USDC bounty</b> in a wallet that <b>nobody has the key to</b>, not even us. Only a quantum computer could ever open it.</>,
    art: (
      <>
        <g transform="translate(14 24) scale(1.02)"><g filter="url(#ink)">
          <path className="ink" d="M30 200 L30 96 Q30 26 100 26 Q170 26 170 96 L170 200" />
          <path className="ink thin" d="M65 200 L65 50 M100 200 L100 26 M135 200 L135 50" />
          <rect className="fill-paper ink" x="20" y="198" width="160" height="14" rx="4" />
          <path className="ink" d="M44 177 L156 177" />
          <Bird />
        </g></g>
        {D('M222 140 L286 140', 'ink dashed', 600)}
        <g className="pop" style={{ animationDelay: '900ms' }}>
          <rect className="fill-paper ink" x="292" y="70" width="150" height="140" rx="12" />
          <circle className="ink" cx="367" cy="140" r="34" />
          <path className="ink" d="M367 112 L367 168 M339 140 L395 140" />
        </g>
        <text className="label-txt" x="367" y="240">$ bounty</text>
        <text className="hand red-txt" x="367" y="56">no key exists</text>
      </>
    ),
  },
  {
    title: 'Alarm',
    caption: <>If that wallet ever moves, quantum attacks are real. The <b>alarm rings</b> and trading <b>pauses</b> so stolen coins can't be dumped.</>,
    art: (
      <>
        <g className="pop">
          <rect className="fill-ink" x="30" y="95" width="100" height="100" rx="8" />
          {[0, 1, 2, 3].map((i) => <path key={i} className="ink" d={`M${44 + i * 24} 95 L${44 + i * 24} 81 M${44 + i * 24} 195 L${44 + i * 24} 209`} />)}
          <text className="chip-txt" x="80" y="154">QPU</text>
        </g>
        {D('M140 145 L165 125 L160 152 L190 132 L182 162 L210 142', 'red thick', 500)}
        <g className="vault-open" style={{ animationDelay: '1100ms' }}>
          <rect className="fill-paper ink" x="222" y="95" width="100" height="100" rx="10" />
          <circle className="ink" cx="272" cy="145" r="24" />
        </g>
        <g className="flash" style={{ animationDelay: '1500ms' }}>
          <text className="alarm-txt" x="405" y="105">ALARM!</text>
          <rect className="fill-red" x="388" y="125" width="12" height="38" rx="2" />
          <rect className="fill-red" x="408" y="125" width="12" height="38" rx="2" />
        </g>
        <text className="hand sm" x="405" y="196">trading paused</text>
        <text className="hand sm" x="82" y="240">quantum computer</text>
        <text className="hand sm" x="272" y="240">bounty wallet</text>
      </>
    ),
  },
  {
    title: 'Lifeboat',
    caption: <>Holders save a <b>12-word secret phrase</b> today. If the alarm ever rings, that phrase proves the coins are yours, even if your wallet key was cracked.</>,
    art: (
      <>
        <g className="bob">
          <path className="fill-yellow ink" d="M110 160 L370 160 L340 205 L140 205 Z" />
          <path className="ink" d="M240 160 L240 70" />
          <path className="fill-paper ink" d="M244 74 L320 150 L244 150 Z" />
          {[150, 185, 290, 325].map((x, i) => <circle key={x} className="fill-paper ink pop" style={{ animationDelay: `${400 + i * 150}ms` }} cx={x} cy="148" r="11" />)}
        </g>
        <path className="wave ink" d="M0 222 q20 -12 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" />
        <g className="pop" style={{ animationDelay: '1300ms' }}>
          <g transform="rotate(6 398 75)">
            <rect className="fill-paper ink" x="350" y="40" width="96" height="70" rx="6" />
            <text className="hand" x="398" y="70">12 words</text>
            <text className="hand green-txt" x="398" y="96">✓ yours</text>
          </g>
        </g>
      </>
    ),
  },
];

export function ExplainerFilm() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const DUR = 6000;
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
            <svg viewBox="0 0 480 270" className="film-svg">{s.art}</svg>
          </div>
        </div>
        <div className="film-side">
          <div className="film-top">
            <span className="film-tag">Scene {i + 1} of {SCENES.length}</span>
            <button className="film-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ pause' : '▶ play'}</button>
          </div>
          <p className="film-caption" key={`c${i}`}>{s.caption}</p>
          <div className="chapters">
            {SCENES.map((sc, n) => (
              <button key={sc.title} className={n === i ? 'on' : n < i ? 'done' : ''} onClick={() => setI(n)}>
                <span className="ch-title">{n + 1}. {sc.title}</span>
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
