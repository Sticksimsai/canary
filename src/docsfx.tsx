// Animated explainers for the docs: how the Qubit's address is derived, where fees go,
// the bonding curve, and what a collapse looks like.
import { useEffect, useState } from 'react';
import { reducedMotion } from './fx';

const HEX = '0123456789abcdef';
const rnd = (n: number) => Array.from({ length: n }, () => HEX[Math.floor(Math.random() * 16)]).join('');

/* seed phrase → SHA-512 → curve point → address, with no key ever made */
export function DeriveAnim({ seed, counter, address }: { seed: string; counter: number; address: string }) {
  const [step, setStep] = useState(0);       // 0 seed, 1 hashing, 2 point, 3 address
  const [hash, setHash] = useState(rnd(32));
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    if (reducedMotion()) { setStep(3); setTyped(address.length); return; }
    const t = setInterval(() => setStep((s) => (s + 1) % 5), 1900);
    return () => clearInterval(t);
  }, [address]);
  useEffect(() => {
    if (step !== 1) return;
    const t = setInterval(() => setHash(rnd(32)), 70);
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => {
    if (step < 3) { setTyped(0); return; }
    if (typed >= address.length) return;
    const t = setTimeout(() => setTyped((n) => Math.min(address.length, n + 3)), 30);
    return () => clearTimeout(t);
  }, [step, typed, address]);
  const on = (i: number) => (step >= i ? 'dv on' : 'dv');
  return (
    <figure className="docfig">
      <div className="derive">
        <div className={on(0)}><span>public phrase</span><b className="mono">"{seed}" + {counter}</b></div>
        <i className={step >= 1 ? 'arrow on' : 'arrow'} />
        <div className={on(1)}><span>SHA-512</span><b className="mono hash">{step >= 1 ? hash : '· · · · · · · ·'}</b></div>
        <i className={step >= 2 ? 'arrow on' : 'arrow'} />
        <div className={on(2)}><span>decode as a curve point</span><b className="mono">{step >= 2 ? 'Q = 8 · P' : '· · ·'}</b></div>
        <i className={step >= 3 ? 'arrow on' : 'arrow'} />
        <div className={on(3) + ' wide'}><span>the Qubit's address</span><b className="mono">{address.slice(0, typed) || '· · ·'}</b></div>
      </div>
      <div className={step >= 3 ? 'nokey on' : 'nokey'}><span className="mono">private key</span><b>never created</b></div>
      <figcaption>The address is computed from public inputs. At no step is a private key generated, so there is none to steal.</figcaption>
    </figure>
  );
}

/* every trade's platform fee → keeper → 20% Qubit, 80% treasury */
export function FeeFlow({ share, every }: { share: number; every: number }) {
  const toQubit = Math.max(1, Math.round((share / 100) * 5));
  return (
    <figure className="docfig">
      <svg viewBox="0 0 760 250" className="feeflow" role="img" aria-label={`Platform fees flow to the keeper, which sends ${share}% to the Qubit and the rest to the treasury`}>
        <path id="ff-in" d="M110 125 L330 125" />
        <path id="ff-q" d="M410 125 C 480 125 500 60 610 60" />
        <path id="ff-t" d="M410 125 C 480 125 500 190 610 190" />
        <g className="node"><circle cx="70" cy="125" r="38" /><text x="70" y="121">trades</text><text x="70" y="139" className="sub">0.75% fee</text></g>
        <g className="node"><circle cx="370" cy="125" r="42" /><text x="370" y="121">keeper</text><text x="370" y="139" className="sub">every {every} min</text></g>
        <g className="node gold"><circle cx="655" cy="60" r="44" /><text x="655" y="56">the Qubit</text><text x="655" y="74" className="sub">{share}%</text></g>
        <g className="node"><circle cx="655" cy="190" r="44" /><text x="655" y="186">treasury</text><text x="655" y="204" className="sub">{100 - share}%</text></g>
        {[0, 1, 2, 3, 4].map((i) => (
          <circle key={`a${i}`} r="4.5" className="coin" visibility="hidden">
            <set attributeName="visibility" to="visible" begin={`${i * 0.48}s`} />
            <animateMotion dur="2.4s" begin={`${i * 0.48}s`} repeatCount="indefinite"><mpath href="#ff-in" /></animateMotion>
          </circle>
        ))}
        {[0, 1, 2, 3, 4].map((i) => (
          <circle key={`b${i}`} r="4.5" className={i < toQubit ? 'coin gold' : 'coin'} visibility="hidden">
            <set attributeName="visibility" to="visible" begin={`${1.2 + i * 0.48}s`} />
            <animateMotion dur="2.4s" begin={`${1.2 + i * 0.48}s`} repeatCount="indefinite"><mpath href={i < toQubit ? '#ff-q' : '#ff-t'} /></animateMotion>
          </circle>
        ))}
      </svg>
      <figcaption>One sweep, one transaction: the keeper claims the fees, feeds the Qubit and forwards the rest. It never holds more than a single claim.</figcaption>
    </figure>
  );
}

/* the bonding curve from $4K to $40K, then graduation */
export function CurveAnim() {
  const W = 760, H = 300, L = 60, R = 30, T = 30, B = 46;
  const pts: [number, number][] = [];
  // constant-product curve: market cap rises tenfold as about 76% of supply is sold
  for (let i = 0; i <= 60; i++) {
    const sold = (i / 60) * 0.76;
    const mc = 4000 / Math.pow(1 - sold / 1.111, 2);
    pts.push([L + (sold / 0.76) * (W - L - R), T + (1 - (Math.min(mc, 40000) - 4000) / 36000) * (H - T - B)]);
  }
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <figure className="docfig">
      <svg viewBox={`0 0 ${W} ${H}`} className="curveanim" role="img" aria-label="Market cap rising along the bonding curve from $4,000 to $40,000">
        {[0, 0.5, 1].map((k) => <line key={k} x1={L} x2={W - R} y1={T + k * (H - T - B)} y2={T + k * (H - T - B)} className="grid" />)}
        <text x={L - 10} y={T + 4} textAnchor="end">$40K</text>
        <text x={L - 10} y={T + (H - T - B) / 2 + 4} textAnchor="end">$22K</text>
        <text x={L - 10} y={H - B + 4} textAnchor="end">$4K</text>
        <text x={L} y={H - 14}>0% sold</text>
        <text x={W - R} y={H - 14} textAnchor="end">76% sold</text>
        <line x1={L} x2={W - R} y1={T} y2={T} className="grad" />
        <text x={W - R} y={T - 10} textAnchor="end" className="gradlabel">graduation: moves to Raydium, liquidity locked</text>
        <path d={`${d} L ${W - R} ${H - B} L ${L} ${H - B} Z`} className="area" />
        <path id="cv-path" d={d} className="line" pathLength={1} />
        <circle r="7" className="dot"><animateMotion dur="7s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear"><mpath href="#cv-path" /></animateMotion></circle>
        <circle r="7" className="ring"><animateMotion dur="7s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear"><mpath href="#cv-path" /></animateMotion></circle>
      </svg>
      <figcaption>Each buy moves the coin up the curve and each sell moves it back down. Early buyers get far more coins per dollar than late ones.</figcaption>
    </figure>
  );
}

/* what a collapse does to the site */
export function CollapseDemo() {
  const [bad, setBad] = useState(false);
  return (
    <figure className="docfig">
      <div className={bad ? 'demo collapsed' : 'demo'}>
        <div className="demo-strip"><i />{bad ? 'The Qubit has collapsed: its bounty moved. Trading on Qpad is paused.' : 'The Qubit · coherent, no quantum break detected'}</div>
        <div className="demo-row">
          <div><span>Launching</span><b>{bad ? 'closed' : 'open'}</b></div>
          <div><span>Trading</span><b>{bad ? 'paused' : 'open'}</b></div>
          <div><span>Keeper</span><b>{bad ? 'stopped' : 'sweeping'}</b></div>
          <div><span>Entangle</span><b>open</b></div>
        </div>
      </div>
      <button className="btn" style={{ marginTop: 14 }} onClick={() => setBad(!bad)}>{bad ? 'Reset the demo' : 'Simulate a collapse'}</button>
      <figcaption>A demonstration only. On the real site the collapsed state can't be reset.</figcaption>
    </figure>
  );
}
