import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, solscan, ago, usd, short } from '../api';
import { useCanary } from '../main';
import { CountUp, Film, Reveal } from '../fx';

export const VERIFY = (seed: string) => `// node verify.mjs   (npm i @noble/curves @noble/hashes bs58)
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import bs58 from 'bs58';
for (let i = 0; ; i++) {
  const h = sha512(new TextEncoder().encode('${seed}' + i)).slice(0, 32);
  let P; try { P = ed25519.Point.fromBytes(h); } catch { continue; }
  const Q = P.clearCofactor();
  if (Q.equals(ed25519.Point.ZERO)) continue;
  console.log(i, bs58.encode(Q.toBytes())); break;
}`;

export type Run = { at: number; fed: number; claimTx: string | null; splitTx: string };
export type Keeper = { address: string; share: number; fedTotal: number; everyMinutes: number; minUsdc: number; nextRunAt: number | null; runs?: Run[] };

export const Out = () => <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden><path d="M5 11l6-6M6 5h5v5" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>;

function WalletCard({ n, role, tone, title, what, liveLabel, live, look, address }:
  { n: string; role: string; tone: 'gold' | 'green' | 'plain'; title: string; what: string; liveLabel: string; live: React.ReactNode; look: string; address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={`qcard wcard2 tone-${tone}`}>
      <div className="w2-top"><span className="w2-n">{n}</span><span className="w2-role">{role}</span></div>
      <h3>{title}</h3>
      <p className="w2-what">{what}</p>
      <div className="w2-live"><span>{liveLabel}</span><b>{live}</b></div>
      <div className="w2-look"><span>On Solscan you should see</span>{look}</div>
      <button className="w2-addr" title="Copy address" onClick={() => { navigator.clipboard?.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
        <code>{address}</code><em>{copied ? 'Copied' : 'Copy'}</em>
      </button>
      <a className="btn full" href={solscan(address)} target="_blank" rel="noreferrer">Open on Solscan <Out /></a>
    </div>
  );
}
const Join = ({ label, back = false }: { label: string; back?: boolean }) => (
  <div className={back ? 'w2-join back' : 'w2-join'} aria-hidden>
    <span>{label}</span>
    <svg viewBox="0 0 60 12" preserveAspectRatio="none"><path d="M0 6h60" /><path d={back ? 'M7 1L1 6l6 5' : 'M53 1l6 5-6 5'} /></svg>
  </div>
);

/** The 15-minute fee cycle as a ring: an arc fills until the next run, a dot keeps orbiting. */
export function CycleRing({ keeper, paused }: { keeper: Keeper | null; paused: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const total = (keeper?.everyMinutes || 15) * 60_000;
  const left = keeper?.nextRunAt ? keeper.nextRunAt - now : null;
  const frac = left === null ? 0 : Math.min(1, Math.max(0, 1 - left / total));
  const mm = left !== null && left > 0 ? `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}` : null;
  const C = 2 * Math.PI * 86;
  const stops = ['Trade', 'Collect', 'Split', 'Feed'];
  return (
    <div className={paused ? 'ring paused' : 'ring'}>
      <svg viewBox="0 0 220 220" aria-hidden>
        <circle cx="110" cy="110" r="86" className="ring-base" />
        <circle cx="110" cy="110" r="86" className="ring-arc" strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 110 110)" />
        <g className="ring-orbit"><circle cx="110" cy="24" r="3.5" /></g>
        {[[110, 24], [196, 110], [110, 196], [24, 110]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="6" className="ring-stop" style={{ animationDelay: `${i * 3}s` }} />
        ))}
      </svg>
      {stops.map((s, i) => <span key={s} className={`ring-l ring-l${i}`}>{s}</span>)}
      <div className="ring-mid">
        <small>{paused ? 'Cycle' : 'Next cycle'}</small>
        <b>{paused ? 'Paused' : mm ?? (left === null ? '··:··' : 'Due now')}</b>
        <small>every {keeper?.everyMinutes || 15} min</small>
      </div>
    </div>
  );
}

export default function Bounty() {
  const [keeper, setKeeper] = useState<Keeper | null>(null);
  useEffect(() => {
    const load = () => api<Keeper>('/api/keeper').then(setKeeper).catch(() => {});
    load(); const t = setInterval(load, 30_000); return () => clearInterval(t);
  }, []);
  const { state, refresh } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function fund() {
    if (!publicKey || !signTransaction) return setVisible(true);
    setBusy(true); setMsg('');
    try {
      const b = await api('/api/bounty/fund/build', { owner: publicKey.toBase58(), amount });
      await signAndSend(b.txs, signTransaction, { kind: 'fund' });
      setMsg('Done. The bounty just got bigger.'); setAmount(''); refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  if (!state) return <p className="muted">Loading…</p>;
  const runs = keeper?.runs || [];
  const share = keeper?.share ?? 20;
  const every = keeper?.everyMinutes ?? 15;

  return (
    <div className="qpage">
      <div className={state.tripped ? 'banner tall alarm' : 'banner tall'}>
        <Film name="qubit" />
        <div><span className="eyebrow">The Qubit</span><h1>One state <em>nobody can measure</em></h1><p>A USDC bounty in a wallet with no key. Only a quantum computer could move it.</p></div>
      </div>

      {/* headline numbers */}
      <div className="qstats">
        <div className="qcard qhero">
          <span className="qk">Bounty</span>
          <div className="qbig"><CountUp value={state.bountyUsdc} /> <small>USDC</small></div>
          <a className="qlink" href={solscan(state.tripwireAta)} target="_blank" rel="noreferrer">See the balance on Solscan <Out /></a>
        </div>
        <div className={state.tripped ? 'qcard qbad' : 'qcard'}>
          <span className="qk">State</span>
          <div className="qmid"><i className="pip" />{state.tripped ? 'Collapsed' : 'Coherent'}</div>
          <p>{state.tripped ? 'The bounty moved.' : 'The bounty has not moved.'} Checked {state.bountyUpdatedAt ? ago(state.bountyUpdatedAt) : '…'}.</p>
          {state.tripped && state.trippedBy && <a className="qlink" href={solscan(state.trippedBy, 'tx')} target="_blank" rel="noreferrer">The transaction <Out /></a>}
        </div>
        <div className="qcard">
          <span className="qk">Fed from fees</span>
          <div className="qmid">{usd(keeper?.fedTotal ?? 0, 2)}</div>
          <p>{share}% of platform fees, sent automatically.</p>
        </div>
        <div className="qcard">
          <span className="qk">Cycles run</span>
          <div className="qmid">{runs.length}{runs.length >= 12 ? '+' : ''}</div>
          <p>{runs[0] ? `Last one ${ago(runs[0].at)}.` : `One every ${every} minutes once fees reach ${usd(keeper?.minUsdc ?? 5)}.`}</p>
        </div>
      </div>
      {state.tripped && <p className="qalert">The Qubit has collapsed. <Link to="/entangle">Check your entanglement →</Link></p>}

      {/* the fee cycle */}
      <Reveal>
        <div className="qhead"><h2>The fee <em>cycle</em></h2><p>The bounty grows on its own. Every {every} minutes, part of what traders paid goes into the Qubit.</p></div>
        <div className="qcycle">
          <div className="qcard qring"><CycleRing keeper={keeper} paused={state.tripped} /></div>
          <ol className="qsteps">
            <li className="qcard"><span>01</span><div><b>Trade</b><p>Every buy and sell on Qpad pays a 0.75% platform fee in USDC.</p></div></li>
            <li className="qcard"><span>02</span><div><b>Collect</b><p>Every {every} minutes the keeper wallet claims the fees that have built up.</p></div></li>
            <li className="qcard"><span>03</span><div><b>Split</b><p>{share}% is set aside for the Qubit in the same transaction.</p></div></li>
            <li className="qcard"><span>04</span><div><b>Feed</b><p>It lands in the bounty wallet. With no key, nothing can take it back out.</p></div></li>
          </ol>
        </div>
      </Reveal>

      <Reveal>
        <div className="qhead"><h2>Recent <em>cycles</em></h2><p>Each one is a real transaction you can open.</p></div>
        {runs.length ? (
          <div className="qruns">
            {runs.map((r, i) => (
              <div className="qcard qrun" key={r.splitTx} style={{ animationDelay: `${i * 50}ms` }}>
                <div className="qrun-top"><span className="qk">{ago(r.at)}</span><i /></div>
                <div className="qmid">+{usd(r.fed, 2)}</div>
                <div className="qlinks">
                  <a href={solscan(r.splitTx, 'tx')} target="_blank" rel="noreferrer">Feed <Out /></a>
                  {r.claimTx && <a href={solscan(r.claimTx, 'tx')} target="_blank" rel="noreferrer">Claim <Out /></a>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="qcard qempty">No cycles yet for this Qubit. The first one runs once {usd(keeper?.minUsdc ?? 5)} of fees has built up. Every transfer in or out is on <a href={solscan(state.tripwireAta)} target="_blank" rel="noreferrer">Solscan <Out /></a></div>
        )}
      </Reveal>

      {/* on-chain */}
      <Reveal>
        <div className="qhead"><h2>See it <em>on-chain</em></h2><p>Three addresses make the Qubit work. Here is what each one is, what it is doing right now, and what to check when you open it.</p></div>
        <div className="w2-row">
          {keeper?.address && <>
            <WalletCard n="1" role="Feeds the bounty" tone="plain" title="The keeper"
              what={`An ordinary wallet run by Qpad's server. Every ${every} minutes it collects trading fees and sends ${share}% of them into the bounty.`}
              liveLabel="Sent to the bounty so far" live={usd(keeper.fedTotal ?? 0, 2)}
              look="USDC going out to the bounty account, one transfer per cycle." address={keeper.address} />
            <Join label={`sends ${share}% of fees`} />
          </>}
          <WalletCard n="2" role="Holds the money" tone="gold" title="The bounty account"
            what="Where the USDC actually sits. Its balance is the bounty figure shown across the site."
            liveLabel="Balance right now" live={<>{usd(state.bountyUsdc, 2)} <small>USDC</small></>}
            look="Deposits coming in, and never a single withdrawal." address={state.tripwireAta} />
          <Join label="belongs to" back />
          <WalletCard n="3" role="Owns it, has no key" tone="green" title="The Qubit"
            what="The wallet the bounty belongs to. No key exists for it, so nobody can sign to move the money. If it ever signs, a quantum computer did it."
            liveLabel="State" live={<><i className="pip" />{state.tripped ? 'Collapsed' : 'Coherent'}</>}
            look="No transaction ever signed by this address." address={state.tripwire} />
        </div>
      </Reveal>

      {/* the idea */}
      <Reveal>
        <div className="qhead"><h2>The idea in <em>one minute</em></h2><p>The name is a metaphor. The Qubit is an ordinary Solana wallet holding USDC. What makes it special is that it has no key.</p></div>
        <div className="qgrid2">
          <div className="qcard qidea"><span>01</span><b>A wallet nobody can open</b><p>A wallet normally starts with a secret key. This one was made backwards, from a public phrase, so no secret key exists. Not for us, not for anyone.</p></div>
          <div className="qcard qidea"><span>02</span><b>Only a quantum computer could</b><p>Working out a wallet's secret key from its address is exactly the job a powerful quantum computer is expected to do one day.</p></div>
          <div className="qcard qidea"><span>03</span><b>So it's a measurement</b><p>While the USDC sits untouched, nobody has broken the keys. If it ever moves, that is public proof that someone can.</p></div>
          <div className="qcard qidea"><span>04</span><b>If it collapses, Qpad pauses</b><p>Launches and trading stop, and holders who <Link to="/entangle">entangled their wallet</Link> can prove what's theirs.</p></div>
        </div>
      </Reveal>

      <Reveal>
        <div className="qcard qfund">
          <div><h3>Make the bounty <em>bigger</em></h3><p>Anyone can add to it. A bigger bounty makes it more likely the first quantum attacker takes it, and so reveals themselves, instead of stealing quietly.</p></div>
          <div>
            <div className="row">
              <input className="small-input" inputMode="decimal" placeholder="USDC" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
              <button className="btn primary" disabled={busy || !amount || state.tripped} onClick={fund}>{busy ? 'Confirm in wallet…' : 'Add to bounty'}</button>
            </div>
            {msg && <p className="small msg" style={{ marginTop: 8 }}>{msg}</p>}
          </div>
        </div>
      </Reveal>

      <details className="sticker">
        <summary>Check it yourself (for developers)</summary>
        <p className="small muted" style={{ marginTop: 10 }}>The address comes from hashing <span className="mono">"{state.tripwireSeed}"</span> plus a counter until it lands on the Ed25519 curve. This script prints counter {state.tripwireCounter} and the Qubit address. Our server marks the Qubit as collapsed if any transaction is <i>signed</i> by this address; deposits never need its signature.</p>
        <pre className="code">{VERIFY(state.tripwireSeed)}</pre>
      </details>

      <details className="sticker">
        <summary>What the Qubit can't do</summary>
        <ul className="small" style={{ marginTop: 10, paddingLeft: 18 }}>
          <li>It relies on the first quantum attacker taking the bounty before, or while, attacking anything else. A bigger bounty makes that more likely, not certain.</li>
          <li>The pause covers trading through Qpad. It can't freeze coins in other apps.</li>
          <li>Recovery based on entanglement proofs and an on-chain pause switch come in phase 2. Entangling now means your proof is dated before anything happens.</li>
        </ul>
      </details>
    </div>
  );
}
