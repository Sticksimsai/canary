// Qpad visuals: logo mark, the line-art canary, a live quantum-interference field,
// the animated launch flow, count-up numbers and scroll reveals.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ── logo: a Bloch sphere drawn as a Q. The gold dot is the qubit's state, its vector runs on as the Q's tail ── */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className="mark" fill="none" stroke="currentColor" strokeLinecap="round">
      <circle cx="15" cy="15" r="11" strokeWidth="2" />
      <ellipse cx="15" cy="15" rx="11" ry="4.2" strokeWidth="1" opacity=".55" />
      <ellipse className="mark-spin" cx="15" cy="15" rx="4.2" ry="11" strokeWidth="1" opacity=".55" />
      <path d="M15 15 L29 29" strokeWidth="2.4" />
      <circle className="mark-dot" cx="15" cy="15" r="2.7" stroke="none" />
    </svg>
  );
}

/* ── the canary: engraved artwork, animated as a short loop ── */
export function CagedCanary({ alarm = false, size = 220 }: { alarm?: boolean; size?: number }) {
  return (
    <span className={alarm ? 'canary-art alarm' : 'canary-art'} style={{ width: size * 1.16, height: size }} aria-hidden>
      <video src="/art/cage.mp4" poster="/art/cage.jpg" autoPlay muted loop playsInline preload="metadata" />
    </span>
  );
}

/* ── background film: a generated loop over its still frame ── */
export function Film({ name, className = '' }: { name: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (reducedMotion()) ref.current?.pause(); }, []);
  return <video ref={ref} className={`film ${className}`} src={`/art/${name}.mp4`} poster={`/art/${name}.jpg`} autoPlay muted loop playsInline preload="metadata" aria-hidden />;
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
