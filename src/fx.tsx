// Canary illustrations and motion: a hand-drawn caged canary,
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

/* small hand-drawn icons (replace emoji) */
export function Icon({ name, size = 40 }: { name: 'usdc' | 'nokey' | 'lock' | 'bird'; size?: number }) {
  const s = { fill: 'none', stroke: 'var(--ink)', strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="ink-icon">
      <g filter="url(#ink)">
        {name === 'usdc' && <>
          <circle cx="24" cy="24" r="17" {...s} fill="#bfe8cc" />
          <path d="M29 17.5c-1.5-1.6-3.4-2.2-5.2-2.2-3 0-5 1.6-5 3.9 0 5.4 10.6 2.8 10.6 8.6 0 2.4-2.2 4.1-5.4 4.1-2.2 0-4.2-.9-5.6-2.4M24 12.5v23" {...s} />
        </>}
        {name === 'nokey' && <>
          <circle cx="15" cy="24" r="7" {...s} fill="#ffe27a" />
          <path d="M22 24h18M35 24v5M30 24v4" {...s} />
          <path d="M8 40L40 8" {...s} stroke="var(--red)" strokeWidth={3.4} />
        </>}
        {name === 'lock' && <>
          <path d="M16 21v-5c0-5 3.6-8 8-8s8 3 8 8v5" {...s} />
          <rect x="11" y="21" width="26" height="19" rx="3" {...s} fill="#ffcd2e" />
          <path d="M24 28v5" {...s} />
        </>}
        {name === 'bird' && <>
          <path d="M9 30l-5 7 7-3" {...s} fill="#ffcd2e" />
          <ellipse cx="20" cy="29" rx="12" ry="9" {...s} fill="#ffcd2e" />
          <circle cx="31" cy="19" r="7" {...s} fill="#ffcd2e" />
          <path d="M37 17l6 2.5-6 2" {...s} fill="#ff8a3d" />
          <circle cx="33" cy="18" r="1.3" fill="var(--ink)" stroke="none" />
        </>}
      </g>
    </svg>
  );
}
