import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, solscan, ago, usd } from '../api';
import { useCanary } from '../main';
import { CagedCanary, CountUp } from '../fx';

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

export default function Bounty() {
  const [keeper, setKeeper] = useState<{ share: number; fedTotal: number; everyMinutes: number } | null>(null);
  useEffect(() => { api<any>('/api/keeper').then(setKeeper).catch(() => {}); }, []);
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
      setMsg('Thank you! The bounty just got bigger.'); setAmount(''); refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  if (!state) return <p className="muted">Loading…</p>;

  return (
    <div className="narrow wide">
      <h1>Meet the canary</h1>
      <p className="hand-note" style={{ marginTop: 6 }}>Miners took canaries underground. If the bird stopped singing, everyone got out.</p>

      <div className="canary-panel sticker">
        <CagedCanary alarm={state.tripped} size={230} />
        <div>
          <div className="bounty"><CountUp value={state.bountyUsdc} /> <small>USDC</small></div>
          <div className={state.tripped ? 'state bad' : 'state'}><i className="pip" />{state.tripped ? 'Alarm: the bounty moved' : 'Singing · the bounty hasn’t moved'}</div>
          <p className="small muted" style={{ marginTop: 10 }}>Checked {state.bountyUpdatedAt ? ago(state.bountyUpdatedAt) : '…'}</p>
          {keeper && <p className="small" style={{ marginTop: 4 }}>Grows on its own: {keeper.share}% of platform fees, fed every {keeper.everyMinutes} minutes{keeper.fedTotal > 0 && <> · {usd(keeper.fedTotal, 2)} fed so far</>}</p>}
          {state.tripped && state.trippedBy && <p>It moved in <a href={solscan(state.trippedBy, 'tx')} target="_blank" rel="noreferrer">this transaction</a>. <Link to="/lifeboat">Go to the lifeboat →</Link></p>}
        </div>
      </div>

      <h3>The idea in one minute</h3>
      <ol className="flow">
        <li><b>A wallet nobody can open.</b> Normally a wallet starts with a secret key. We made this one backwards, from a public phrase, so no secret key exists. Not for us, not for anyone.</li>
        <li><b>Only a quantum computer could open it.</b> Working out a wallet's secret key from its address is exactly the job a powerful quantum computer is expected to do one day.</li>
        <li><b>So it's an alarm.</b> We put USDC in it as a bounty. If that money ever moves, someone has broken crypto keys, and it's public proof.</li>
        <li><b>When it rings, Qpad protects holders.</b> Launches and trading pause, and holders use their <Link to="/lifeboat">lifeboat phrase</Link> to prove what's theirs.</li>
      </ol>

      <h3>The bounty wallet</h3>
      <div className="addr sticker">
        <a href={solscan(state.tripwire)} target="_blank" rel="noreferrer">{state.tripwire}</a>
        <button className="link" onClick={() => navigator.clipboard.writeText(state.tripwire)}>copy</button>
      </div>

      <h3>Make the bounty bigger</h3>
      <p className="muted small">A share of every trading fee is fed in automatically. Anyone can add more. A bigger bounty makes it more likely the first quantum attacker rings the alarm instead of stealing quietly.</p>
      <div className="row">
        <input className="small-input" inputMode="decimal" placeholder="USDC" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        <button className="btn primary" disabled={busy || !amount || state.tripped} onClick={fund}>{busy ? 'Confirm in wallet…' : 'Add to bounty'}</button>
      </div>
      {msg && <p className="small msg" style={{ marginTop: 8 }}>{msg}</p>}

      <details className="sticker">
        <summary>Check it yourself (for developers)</summary>
        <p className="small muted" style={{ marginTop: 10 }}>The address comes from hashing <span className="mono">"{state.tripwireSeed}"</span> plus a counter until it lands on the Ed25519 curve. This script prints counter {state.tripwireCounter} and the address above. Our server raises the alarm if any transaction is <i>signed</i> by this address; deposits never need its signature.</p>
        <pre className="code">{VERIFY(state.tripwireSeed)}</pre>
      </details>

      <details className="sticker">
        <summary>What the canary can't do</summary>
        <ul className="small" style={{ marginTop: 10, paddingLeft: 18 }}>
          <li>It relies on the first quantum attacker taking the bounty before, or while, attacking anything else. A bigger bounty makes that more likely, not certain.</li>
          <li>The pause covers trading through Qpad. It can't freeze coins in other apps.</li>
          <li>Lifeboat payouts and an on-chain pause switch come in phase 2. Saving your phrase now means your proof is dated before anything happens.</li>
        </ul>
      </details>
    </div>
  );
}
