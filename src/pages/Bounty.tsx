import { useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, usd, solscan, ago } from '../api';
import { useCanary } from '../main';
import { QuantumField, Orbitals, CountUp, BootText } from '../fx';

const VERIFY = (seed: string) => `// node verify.mjs  (npm i @noble/curves @noble/hashes bs58)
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

export default function Bounty() {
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
      const r = await signAndSend(b.tx, signTransaction, { kind: 'fund' });
      setMsg('Thanks. Bounty topped up · ' + r.signature.slice(0, 10) + '…'); setAmount(''); refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  if (!state) return <p className="muted">Loading…</p>;

  return (
    <div className="narrow wide">
      <h1><BootText text="The quantum tripwire" /></h1>
      <div className="bounty-panel card">
        <QuantumField />
        <Orbitals size={190} alarm={state.tripped} />
        <div>
          <div className="label">Bounty · USDC</div>
          <div className="bounty-num big"><CountUp value={state.bountyUsdc} /></div>
          <div className="muted small">checked {state.bountyUpdatedAt ? ago(state.bountyUpdatedAt) : '…'} · private key: none</div>
          <span className={state.tripped ? 'ket bad big' : 'ket ok big'}>|ψ⟩ = |{state.tripped ? 'TRIPPED' : 'ARMED'}⟩</span>
        </div>
      </div>
      {state.tripped && state.trippedBy && (
        <div className="tripped-box">Tripped by <a href={solscan(state.trippedBy, 'tx')} target="_blank" rel="noreferrer">this transaction</a>.</div>
      )}

      <h3>Tripwire address</h3>
      <div className="addr card">
        <a href={solscan(state.tripwire)} target="_blank" rel="noreferrer">{state.tripwire}</a>
        <button className="link" onClick={() => navigator.clipboard.writeText(state.tripwire)}>copy</button>
      </div>
      <p className="small muted">USDC account: <a className="mono" href={solscan(state.tripwireAta)} target="_blank" rel="noreferrer">{state.tripwireAta}</a></p>

      <h3>Why nobody can spend it</h3>
      <p>A Solana address is an Ed25519 public key. Normally someone picks a secret number first and the address comes from it.
        This one was made the other way round: we hashed a public phrase until the result landed on the curve, then used that point as the address.
        No secret number was ever chosen, so nobody, including us, can sign for it.</p>
      <p>Finding that secret number from the address is the problem a large quantum computer is expected to solve (Shor's algorithm).
        So the only way this USDC ever moves is if someone breaks Ed25519. If it does, that's on-chain proof that quantum attacks are real.</p>

      <h3>What happens if it moves</h3>
      <ol className="flow">
        <li>Our watcher checks every transaction touching the tripwire. Any transaction <i>signed</i> by the tripwire key trips the alarm. Deposits and fee feeds never need its signature, so they can't trip it.</li>
        <li>The circuit breaker switches on: launching and trading on Canary are paused, so stolen coins can't be dumped into USDC liquidity through us.</li>
        <li>The lifeboat opens: holders prove ownership by revealing the secret phrase behind their ticket, not with a wallet signature that could have been forged.</li>
      </ol>

      <h3>Verify it yourself</h3>
      <p className="small muted">Seed phrase <span className="mono">"{state.tripwireSeed}"</span> + counter. This script should print counter {state.tripwireCounter} and the address above.</p>
      <pre className="code notch">{VERIFY(state.tripwireSeed)}</pre>

      <h3>Grow the bounty</h3>
      <p className="small muted">Part of the platform's trading fees go here automatically. Anyone can add more. The bigger it is, the more likely the first quantum attacker sets off the alarm instead of stealing quietly.</p>
      <div className="row">
        <input className="amount small-input" inputMode="decimal" placeholder="USDC" value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        <button className="btn primary" disabled={busy || !amount || state.tripped} onClick={fund}>{busy ? 'Confirm…' : 'Add to bounty'}</button>
      </div>
      {msg && <p className="small msg">{msg}</p>}

      <h3>Honest limits</h3>
      <ul className="small muted">
        <li>It relies on a quantum attacker spending the tripwire before, or while, attacking anything else. A bigger bounty makes that more likely, not certain.</li>
        <li>The circuit breaker pauses trading through Canary. It can't freeze coins in other apps, and it can't stop Ed25519 being broken elsewhere.</li>
        <li>Lifeboat payouts and an on-chain breaker come with the Canary program (phase 2). Register tickets now so your proof is timestamped before anything happens.</li>
      </ul>
    </div>
  );
}
