// Qpad visuals: logo mark, generated film loops and stills,
// the animated launch flow, count-up numbers and scroll reveals.
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ── logo ── */
export function Mark({ size = 30 }: { size?: number }) {
  return <img className="mark" src="/qpad-logo-96.png" width={size} height={size} alt="" />;
}

/* ── background film: a generated loop over its still frame ── */
export function Film({ name, className = '' }: { name: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (reducedMotion()) ref.current?.pause(); }, []);
  return <video ref={ref} className={`film ${className}`} src={`/art/${name}.mp4`} poster={`/art/${name}.jpg`} autoPlay muted loop playsInline preload="metadata" aria-hidden />;
}

/* the how-it-works film: plays muted when in view, with a button to restart it with sound */
export function HowVideo({ name = 'how' }: { name?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.35 });
    io.observe(v); return () => io.disconnect();
  }, []);
  const soundOn = () => { const v = ref.current; if (!v) return; v.muted = false; v.currentTime = 0; v.play().catch(() => {}); setMuted(false); };
  return (
    <div className="how-video">
      <video ref={ref} src={`/art/${name}.mp4`} poster={`/art/${name}.jpg`} muted loop playsInline preload="metadata" controls={!muted}
        onVolumeChange={(e) => setMuted((e.target as HTMLVideoElement).muted)} />
      {muted && <button className="btn sound-btn" onClick={soundOn}>Play with sound</button>}
    </div>
  );
}

/* a still painting with a very slow drift, for places without a film loop */
export function Still({ name, className = '' }: { name: string; className?: string }) {
  return <img className={`film still ${className}`} src={`/art/${name}.jpg`} alt="" loading="lazy" aria-hidden />;
}

/* ── the launch flow, animated: a pulse travels through each stage ── */
const FLOW = [
  ['Launch', 'Starts at $4K, priced in USDC'],
  ['Trade', 'Creator earns 0.5% of every trade'],
  ['Graduate', 'At $40K it moves to Raydium, liquidity locked'],
  ['Watched', 'The Qubit watches every coin'],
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

/* ── cipher word: decrypts into place, holds, re-encrypts, loops ── */
const GLYPHS = '0123456789abcdef#%&$@*+=/<>';
const glyph = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];
export function Cipher({ text, delay = 0, hold = 4600 }: { text: string; delay?: number; hold?: number }) {
  const n = text.length;
  // open[i] true = real letter shown; chars[i] = the cipher glyph while it is closed
  const [open, setOpen] = useState<boolean[]>(() => Array(n).fill(false));
  const [chars, setChars] = useState<string[]>(() => Array.from({ length: n }, glyph));
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setOpen(Array(n).fill(true)); return; }
    const IN = 300 + n * 130, OUT = n * 70 + 650, LOOP = IN + hold + OUT;
    const t0 = performance.now() + delay;
    let last = '';
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const t = performance.now() - t0;
      if (t < 0) { setChars((c) => c.map((x) => (Math.random() < 0.5 ? glyph() : x))); return; }
      const p = t % LOOP;
      const next = Array.from({ length: n }, (_, i) =>
        p < IN ? p > 300 + i * 130            // decrypt, left to right
        : p < IN + hold ? true                 // hold the word
        : p - IN - hold < i * 70);             // encrypt again, left to right
      const key = next.join();
      if (key !== last) { last = key; setOpen(next); }
      if (next.includes(false)) setChars((c) => c.map((x) => (Math.random() < 0.45 ? glyph() : x)));
    }, 55);
    return () => window.clearInterval(id);
  }, [n, delay, hold]);
  const done = open.every(Boolean);
  return (
    <span className={done ? 'cipher is-open' : 'cipher'} aria-label={text}>
      {text.split('').map((ch, i) => (
        <span key={i} className={open[i] ? 'cl on' : 'cl'} aria-hidden="true">
          <span className="cl-real">{ch}</span>
          <span className="cl-code">{chars[i]}</span>
        </span>
      ))}
    </span>
  );
}
