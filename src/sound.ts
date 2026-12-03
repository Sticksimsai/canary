// A tiny canary synthesiser: real-sounding song phrases (trills, warbles, whistles) made with Web Audio.
// Browsers only allow sound after a tap, so everything starts from a click.
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let timer: number | null = null;

function ctx() {
  if (!ac) {
    ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0.22; master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

function syllable(t: number, f0: number, f1: number, dur: number, vib = 0, gain = 1) {
  const a = ctx();
  const o = a.createOscillator(), h = a.createOscillator(), g = a.createGain(), hg = a.createGain();
  o.type = 'sine'; h.type = 'sine';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  h.frequency.setValueAtTime(f0 * 2, t); h.frequency.exponentialRampToValueAtTime(f1 * 2, t + dur);
  if (vib) {
    const lfo = a.createOscillator(), lg = a.createGain();
    lfo.frequency.value = 60; lg.gain.value = f0 * vib; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur);
  }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
  hg.gain.value = 0.25;
  o.connect(g); h.connect(hg); hg.connect(g); g.connect(master!);
  o.start(t); h.start(t); o.stop(t + dur + 0.02); h.stop(t + dur + 0.02);
}

const KINDS: [number, number, number, number, [number, number], number][] = [
  [3900, 3100, 0.03, 24, [8, 14], 0],
  [2700, 3600, 0.08, 9, [4, 6], 0.02],
  [4600, 2600, 0.022, 30, [10, 18], 0],
  [3200, 3300, 0.06, 14, [6, 10], 0.08],
  [2400, 4200, 0.045, 16, [5, 8], 0],
];

/** Sings one phrase; returns its length in seconds. */
export function phrase() {
  const a = ctx();
  const [f0, f1, d, rate, [lo, hi], vib] = KINDS[Math.floor(Math.random() * KINDS.length)];
  const n = lo + Math.floor(Math.random() * (hi - lo + 1)), s = 0.92 + Math.random() * 0.18, t0 = a.currentTime + 0.02;
  for (let k = 0; k < n; k++) syllable(t0 + k / rate, f0 * s, f1 * s, d, vib, 0.75 + 0.25 * Math.sin((k / n) * Math.PI));
  return n / rate;
}

export function startSinging() {
  stopSinging();
  const loop = () => { const len = phrase(); timer = window.setTimeout(loop, (len + 0.15 + Math.random() * 0.5) * 1000); };
  loop();
}
export function stopSinging() { if (timer) { clearTimeout(timer); timer = null; } }
export const isSinging = () => timer !== null;

export function squawk() {
  const a = ctx(); const t = a.currentTime;
  for (let k = 0; k < 4; k++) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(1800, t + k * 0.22); o.frequency.exponentialRampToValueAtTime(900, t + k * 0.22 + 0.18);
    g.gain.setValueAtTime(0.5, t + k * 0.22); g.gain.exponentialRampToValueAtTime(0.001, t + k * 0.22 + 0.2);
    o.connect(g); g.connect(master!); o.start(t + k * 0.22); o.stop(t + k * 0.22 + 0.21);
  }
}
