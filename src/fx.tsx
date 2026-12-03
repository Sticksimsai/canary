// Qpad visuals: logo mark, the line-art canary, a live quantum-interference field,
// the animated launch flow, count-up numbers and scroll reveals.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ── logo: a q made of an orbit, with the canary as its qubit ── */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="mark">
      <circle cx="15" cy="14.5" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M19.6 19.2 L25 25" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle className="mark-dot" cx="20.3" cy="8.9" r="2.6" />
    </svg>
  );
}

/* ── the canary: engraved line-art cage, softly lit bird ───── */
export function CagedCanary({ alarm = false, size = 220 }: { alarm?: boolean; size?: number }) {
  const bars = [52, 64, 76, 88, 112, 124, 136, 148];
  const top = (x: number) => 112 - Math.sqrt(Math.max(0, 60 * 60 - (x - 100) ** 2));
  return (
    <svg viewBox="0 0 200 240" width={size} height={size * 1.2} className={alarm ? 'canary alarm' : 'canary'} aria-hidden>
      <defs>
        <radialGradient id="cg-glow" cx="50%" cy="58%" r="50%">
          <stop offset="0" stopColor={alarm ? '#ff5d6c' : '#f5c842'} stopOpacity=".28" />
          <stop offset="1" stopColor={alarm ? '#ff5d6c' : '#f5c842'} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cg-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset=".55" stopColor="#f5c842" />
          <stop offset="1" stopColor="#d99a1e" />
        </linearGradient>
        <linearGradient id="cg-wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e8b53a" />
          <stop offset="1" stopColor="#b87a12" />
        </linearGradient>
      </defs>
      <ellipse className="cg-glow" cx="100" cy="150" rx="95" ry="85" fill="url(#cg-glow)" />
      <g className="cg-cage">
        <path d="M100 8 C108 10 108 20 100 22 L100 52" />
        <path d="M40 206 L40 112 C40 74 66 52 100 52 C134 52 160 74 160 112 L160 206" />
        {bars.map((x) => <path key={x} d={`M${x} 206 L${x} ${top(x).toFixed(1)}`} className="bar" />)}
        <path d="M100 206 L100 52" className="bar" />
        <path d="M40 112 L160 112" />
        <path d="M44 150 L156 150" className="bar faint" />
        <rect x="28" y="204" width="144" height="10" rx="2" />
        <rect x="36" y="214" width="128" height="6" rx="1.5" className="faint" />
        <path d="M52 192 L148 192" className="perch" />
      </g>
      <g className="cg-bird" transform="translate(12 18) scale(.82)">
        <path className="tail" d="M74 170 L40 190 L50 176 L34 176 Z" fill="url(#cg-wing)" />
        <g className="breath">
          <path className="body" d="M70 166 C66 144 84 126 106 126 C126 126 140 138 142 154 C144 172 128 186 104 186 C88 186 74 180 70 166 Z" fill="url(#cg-body)" />
          <path className="wing" d="M82 152 C96 136 120 140 128 158 C114 170 94 170 82 152 Z" fill="url(#cg-wing)" />
          <path className="feather" d="M92 156 C102 150 112 152 118 160 M96 162 C104 158 112 159 116 164" />
        </g>
        <g className="head">
          <circle cx="132" cy="116" r="19" fill="url(#cg-body)" />
          {alarm
            ? <path d="M148 108 L166 101 L152 114 L166 128 L148 121 Z" fill="#f08a2c" />
            : <path className="beak" d="M149 111 L165 117 L149 123 Z" fill="#f08a2c" />}
          <circle cx="138" cy="111" r="3.2" fill="#121212" />
          <circle cx="139.2" cy="109.8" r="1" fill="#fff" />
          <circle cx="130" cy="124" r="4" fill="#ff8f7a" opacity=".55" />
          <path className="crest" d="M122 100 C120 88 130 92 131 86 C134 92 136 94 134 99" fill="url(#cg-body)" />
        </g>
        <path className="legs" d="M98 184 L96 200 M110 184 L112 200" />
      </g>
      {!alarm && (
        <g className="cg-notes">
          <text x="150" y="104">♪</text><text x="160" y="84">♫</text><text x="152" y="66">♪</text>
        </g>
      )}
      {alarm && <g className="cg-rings"><circle cx="100" cy="140" r="56" /><circle cx="100" cy="140" r="56" /></g>}
    </svg>
  );
}

/* ── live quantum-interference field for hero backgrounds ──── */
export function QuantumField({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true, t0 = performance.now();
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); }, { threshold: 0 });
    io.observe(cv);
    const still = reducedMotion();

    function frame(now: number) {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      const gap = w < 700 ? 18 : 22;
      // two drifting wave sources: their interference is what lights the lattice
      const s1 = { x: w * (0.62 + 0.10 * Math.sin(t * 0.13)), y: h * (0.38 + 0.12 * Math.cos(t * 0.11)) };
      const s2 = { x: w * (0.86 + 0.06 * Math.cos(t * 0.09)), y: h * (0.72 + 0.10 * Math.sin(t * 0.15)) };
      const k = 0.04, om = 1.4;
      for (let y = gap / 2; y < h; y += gap) {
        for (let x = gap / 2; x < w; x += gap) {
          const r1 = Math.hypot(x - s1.x, y - s1.y), r2 = Math.hypot(x - s2.x, y - s2.y);
          const a = Math.sin(k * r1 - om * t) / (1 + r1 * 0.0015) + Math.sin(k * r2 - om * t * 0.9) / (1 + r2 * 0.0015);
          const i = Math.min(1, (a * a) / 1.6); // probability ~ amplitude squared
          const fade = Math.min(1, 0.12 + x / (w * 0.6)); // keep the text side calm
          const v = i * fade;
          if (v < 0.02) continue;
          const rad = 0.7 + v * 2.4;
          ctx.fillStyle = v > 0.5 ? `rgba(245,200,66,${Math.min(0.85, v * 0.9)})` : `rgba(237,237,234,${0.08 + v * 0.7})`;
          ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    function loop() {
      cancelAnimationFrame(raf);
      const step = (now: number) => { frame(now); if (visible && !still) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, []);
  return <canvas ref={ref} className={`qfield ${className}`} aria-hidden />;
}

/* ── the launch flow, animated: a pulse travels through each stage ── */
const FLOW = [
  ['Launch', 'Starts at $4K, priced in USDC'],
  ['Trade', 'Creator earns 0.5% of every trade'],
  ['Graduate', 'At $40K it moves to Raydium, liquidity locked'],
  ['Watched', 'The canary guards every coin'],
];
export function HowFlow({ vertical = false }: { vertical?: boolean }) {
  return (
    <ol className={vertical ? 'flowline vertical' : 'flowline'}>
      <span className="flow-track" aria-hidden><i /></span>
      {FLOW.map(([t, d], i) => (
        <li key={t} style={{ ['--i' as any]: i }}>
          <span className="node"><b>{i + 1}</b></span>
          <div><strong>{t}</strong><p>{d}</p></div>
        </li>
      ))}
    </ol>
  );
}

/* ── line-art icons ──────────────────────────────────────── */
export function Icon({ name, size = 28 }: { name: 'usdc' | 'nokey' | 'lock' | 'bird' | 'wave' | 'fee'; size?: number }) {
  const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="icon">
      {name === 'usdc' && <><circle cx="16" cy="16" r="11" {...s} /><path d="M19.5 11.6c-1-1-2.3-1.5-3.6-1.5-2 0-3.4 1.1-3.4 2.6 0 3.7 7.2 1.9 7.2 5.9 0 1.6-1.5 2.8-3.7 2.8-1.5 0-2.9-.6-3.8-1.6M16 8.5v15" {...s} /></>}
      {name === 'nokey' && <><circle cx="10" cy="16" r="4.5" {...s} /><path d="M14.5 16h12M23 16v3.5M19.5 16v3" {...s} /><path d="M5 27L27 5" {...s} /></>}
      {name === 'lock' && <><path d="M11 14v-3.5a5 5 0 0110 0V14" {...s} /><rect x="7.5" y="14" width="17" height="12" rx="2" {...s} /><path d="M16 18.5v3" {...s} /></>}
      {name === 'bird' && <><path d="M6 21l-3 4.5 4.6-2" {...s} /><path d="M7 20c0-4.4 3.6-7.5 8-7.5 1.2-3.2 3.6-5 6.4-5 2.2 0 4 1.4 4.6 3.4L29 12l-3 .8c-.4 6.6-5 10.7-11 10.7-4.4 0-8-1.4-8-3.5z" {...s} /><circle cx="22.5" cy="11" r=".9" fill="currentColor" /></>}
      {name === 'wave' && <><path d="M3 16c3-6 5-6 8 0s5 6 8 0 5-6 8 0" {...s} /><path d="M3 22c3-4 5-4 8 0s5 4 8 0 5-4 8 0" {...s} opacity=".5" /></>}
      {name === 'fee' && <><path d="M6 24l7-7 4 4 9-11" {...s} /><path d="M20 10h6v6" {...s} /></>}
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
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect(); } }, { rootMargin: '0px 0px -6% 0px' });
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
    const start = performance.now(), a = from.current, dur = 1200;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      setShown(a + (value - a) * (1 - Math.pow(1 - k, 4)));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{prefix}{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
}
