// Canary visual effects: quantum interference field, qubit orbitals, CRT boot, glitch text,
// card spotlight, scroll reveal, count-up numbers and a pixel canary. All honour reduced motion.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* ── pixel canary ─────────────────────────────────────────── */
const CANARY = [
  '................',
  '.......YYYY.....',
  '......YYYYYY....',
  '......YYKYYYOO..',
  '......YYYYYYO...',
  '.......YYYYY....',
  '....YYYYYYYY....',
  '..YYYYYYYYYYY...',
  '.YYYDDDDYYYYY...',
  '.YYYYDDDDYYYY...',
  '..YYYYYYYYYYY...',
  '...YYYYYYYYY....',
  '.....YYYYYY.....',
  '......O..O......',
  '.....OO.OO......',
  '................',
];
const PX: Record<string, string> = { Y: '#ffd84a', D: '#d9a514', O: '#ff8a3d', K: '#04050a' };
export function PixelCanary({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden>
      {CANARY.flatMap((row, y) => Array.from(row).map((c, x) => c === '.' ? null :
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={PX[c]} className={c === 'K' ? 'px-eye' : undefined} />))}
    </svg>
  );
}

/* ── quantum interference field (canvas) ─────────────────────
   A dot grid lit by |ψ|² of two moving wave sources, plus the cursor as a third. */
export function QuantumField({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const still = reducedMotion();
    let w = 0, h = 0, raf = 0, t = 0, mx = -1e4, my = -1e4;
    const GAP = 9;
    const resize = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const s1x = w * (0.3 + 0.12 * Math.sin(t * 0.37)), s1y = h * (0.45 + 0.2 * Math.cos(t * 0.29));
      const s2x = w * (0.72 + 0.1 * Math.cos(t * 0.31)), s2y = h * (0.5 + 0.22 * Math.sin(t * 0.41));
      for (let y = GAP / 2; y < h; y += GAP) {
        for (let x = GAP / 2; x < w; x += GAP) {
          const d1 = Math.hypot(x - s1x, y - s1y), d2 = Math.hypot(x - s2x, y - s2y), d3 = Math.hypot(x - mx, y - my);
          let psi = Math.cos(d1 * 0.06 - t * 2.2) + Math.cos(d2 * 0.06 - t * 2.2);
          if (d3 < 220) psi += 1.4 * Math.cos(d3 * 0.09 - t * 3) * (1 - d3 / 220);
          const p = (psi * psi) / 9; // probability density, 0..~1
          const edge = Math.min(1, Math.min(x, w - x, y, h - y) / 80);
          const a = Math.min(1, p) * 0.95 * edge;
          if (a < 0.04) continue;
          const hot = p > 0.55;
          ctx.fillStyle = hot ? `rgba(255,216,74,${a})` : `rgba(120,200,255,${a * 0.7})`;
          const sz = hot ? 2.4 : 1.6;
          ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
      }
    };
    const loop = () => { t += 0.016; draw(); raf = requestAnimationFrame(loop); };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', move, { passive: true });
    if (still) draw(); else loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); window.removeEventListener('pointermove', move); };
  }, []);
  return <canvas ref={ref} className={`qfield ${className}`} aria-hidden />;
}

/* ── qubit orbitals around a pixel canary ─────────────────── */
export function Orbitals({ size = 220, alarm = false }: { size?: number; alarm?: boolean }) {
  return (
    <div className={`orbitals ${alarm ? 'alarm' : ''}`} style={{ width: size, height: size }} aria-hidden>
      {[0, 60, 120].map((r, i) => (
        <div key={r} className="orbit" style={{ '--r': `${r}deg`, '--d': `${6 + i * 2.5}s` } as CSSProperties}>
          <i className="electron" />
        </div>
      ))}
      <div className="nucleus"><PixelCanary size={size * 0.36} className="breathe" /></div>
    </div>
  );
}

/* ── CRT boot screen, once per session ────────────────────── */
const LINES = [
  'CANARY QPU v1 · quantum tripwire launchpad',
  '> deriving tripwire from public seed ...... OK',
  '> searching for its private key ........... NONE',
  '> pairing launches with USDC .............. OK',
  '> locking liquidity forever ............... OK',
];
export function BootScreen() {
  const [show, setShow] = useState(false);
  const [n, setN] = useState(0);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem('canary-booted') === '1'; sessionStorage.setItem('canary-booted', '1'); } catch { /* private mode */ }
    if (!seen && !reducedMotion()) setShow(true);
  }, []);
  useEffect(() => {
    if (!show) return;
    const timers = LINES.map((_, i) => setTimeout(() => setN(i + 1), 380 + i * 240));
    const end = setTimeout(() => setClosing(true), 380 + LINES.length * 240 + 650);
    const skip = () => setClosing(true);
    window.addEventListener('keydown', skip);
    return () => { timers.forEach(clearTimeout); clearTimeout(end); window.removeEventListener('keydown', skip); };
  }, [show]);
  useEffect(() => { if (closing) { const t = setTimeout(() => setShow(false), 420); return () => clearTimeout(t); } }, [closing]);
  if (!show) return null;
  return (
    <div className="boot" onClick={() => setClosing(true)}>
      <div className={closing ? 'crt-off boot-inner' : 'crt-on boot-inner'}>
        <PixelCanary size={88} className="breathe" />
        <div className="boot-title glow">CANARY</div>
        <pre className="boot-log">
          {LINES.slice(0, n).map((l, i) => {
            const m = l.match(/(OK|NONE)$/);
            return <div key={i} className="slide-in">{m ? l.slice(0, -m[0].length) : l}{m && <span className={m[0] === 'OK' ? 'ok' : 'none'}>{m[0]}</span>}</div>;
          })}
          {n >= LINES.length && <div className="slide-in cy">{'> state |ARMED⟩'}<span className="cursor" /></div>}
        </pre>
        <div className="boot-bar"><i style={{ width: `${(n / LINES.length) * 100}%` }} /></div>
        <div className="boot-skip">click or press any key</div>
      </div>
    </div>
  );
}

/* ── per-letter power-on headline with RGB glitch ─────────── */
export function BootText({ text, start = 0, step = 28 }: { text: string; start?: number; step?: number }) {
  let i = 0;
  return (
    <span className="glitch" data-text={text} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} className="boot-word" aria-hidden>
          {Array.from(word).map((ch) => <span key={i} className="boot-ch" style={{ animationDelay: `${start + i++ * step}ms` }}>{ch}</span>)}
          {w < text.split(' ').length - 1 && <span className="boot-ch" style={{ animationDelay: `${start + i++ * step}ms` }}>{' '}</span>}
        </span>
      ))}
    </span>
  );
}

/* ── one listener: spotlight follows the cursor on any .card ─ */
export function Spotlight() {
  useEffect(() => {
    if (reducedMotion()) return;
    let last: HTMLElement | null = null;
    const on = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.('.card') as HTMLElement | null;
      if (last && last !== card) last.classList.remove('lit');
      last = card;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--sx', `${e.clientX - r.left}px`);
      card.style.setProperty('--sy', `${e.clientY - r.top}px`);
      card.classList.add('lit');
    };
    window.addEventListener('pointermove', on, { passive: true });
    return () => window.removeEventListener('pointermove', on);
  }, []);
  return null;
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
      const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{prefix}{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
}

/* ── scrambling text: decodes like a measurement collapsing ─ */
const GLYPHS = '01|⟩⟨ψΦ#%&*+=<>';
export function Collapse({ text, className = '' }: { text: string; className?: string }) {
  const [out, setOut] = useState(text);
  useEffect(() => {
    if (reducedMotion()) { setOut(text); return; }
    let frame = 0;
    const total = 18;
    const id = setInterval(() => {
      frame++;
      setOut(Array.from(text).map((c, i) => (c === ' ' || i < (frame / total) * text.length) ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0]).join(''));
      if (frame >= total) { clearInterval(id); setOut(text); }
    }, 40);
    return () => clearInterval(id);
  }, [text]);
  return <span className={className}>{out}</span>;
}
