import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, solscan, ago } from '../api';
import { newPhrase, commitmentFor, isValidPhrase } from '../lifeboat';
import { useCanary } from '../main';
import { Film } from '../fx';

type Ticket = { wallet: string; commitment: string; tx: string; at: number };

export default function Lifeboat() {
  const { state } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [phrase, setPhrase] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [check, setCheck] = useState('');
  const wallet = publicKey?.toBase58();

  useEffect(() => { if (wallet) api<Ticket[]>(`/api/lifeboat/${wallet}`).then(setTickets).catch(() => {}); }, [wallet]);

  async function register() {
    if (!publicKey || !signTransaction || !wallet) return setVisible(true);
    setBusy(true); setMsg('');
    try {
      const commitment = commitmentFor(wallet, phrase);
      const b = await api('/api/lifeboat/build', { owner: wallet, commitment });
      const r = await signAndSend(b.txs, signTransaction, { kind: 'lifeboat', owner: wallet, commitment });
      setMsg('Done! Your seat on the lifeboat is saved.');
      setTickets([...tickets, { wallet, commitment, tx: r.signature, at: Date.now() }]);
      setPhrase(''); setSaved(false);
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  const checkResult = wallet && check && isValidPhrase(check)
    ? tickets.some((t) => t.commitment === commitmentFor(wallet, check)) ? 'match' : 'nomatch' : '';

  return (
    <div className="narrow wide">
      <div className="banner">
        <Film name="boat" />
        <div><h1>The <em>lifeboat</em></h1><p>Save a seat now, in case you ever need it.</p></div>
      </div>
      {state?.tripped && <div className="tripped-box">The alarm has gone off. Keep your phrase safe and offline, and never type it into any other site.</div>}

      <h3>Why you'd want one</h3>
      <ol className="flow">
        <li>If quantum computers ever crack crypto wallets, an attacker could sign as you. <b>Your wallet alone stops proving the coins are yours.</b></li>
        <li>So today you make a <b>12-word secret phrase</b>, separate from your wallet. Only a scrambled fingerprint of it goes on-chain.</li>
        <li>Quantum computers can't unscramble that fingerprint. If the alarm rings, <b>revealing the phrase proves you're the real owner</b>.</li>
      </ol>

      <div className="sticker" style={{ padding: 20, marginTop: 10 }}>
        {!wallet ? (
          <div className="row between"><span>Connect your wallet to save a seat.</span><button className="btn primary" onClick={() => setVisible(true)}>Connect wallet</button></div>
        ) : !phrase ? (
          <div className="row between"><span>Step 1: make your secret phrase. It never leaves this browser.</span><button className="btn primary" onClick={() => setPhrase(newPhrase())}>Make my phrase</button></div>
        ) : (
          <div className="form" style={{ marginTop: 0 }}>
            <b>Step 2: write these 12 words down on paper.</b>
            <div className="phrase sticker">{phrase.split(' ').map((w, i) => <span key={i} style={{ animationDelay: `${i * 40}ms` }}><i>{i + 1}</i>{w}</span>)}</div>
            <div className="row">
              <button className="btn" onClick={() => navigator.clipboard.writeText(phrase)}>Copy</button>
              <button className="btn" onClick={() => setPhrase(newPhrase())}>Make a different one</button>
            </div>
            <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
              I've written it down. If I lose it, my lifeboat seat is lost too.</label>
            <button className="btn primary full" disabled={!saved || busy} onClick={register}>{busy ? 'Confirm in your wallet…' : 'Step 3: save my seat'}</button>
          </div>
        )}
        {msg && <p className={msg.startsWith('Done') ? 'ok-text' : 'msg'} style={{ marginTop: 12 }}>{msg}</p>}
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Costs only a tiny Solana fee. Don't reuse your wallet's recovery phrase here, and don't reuse this phrase anywhere else.</p>

      {wallet && tickets.length > 0 && (
        <>
          <h3>Your seats</h3>
          <ul className="tickets">
            {tickets.map((t) => (
              <li key={t.tx}><span className="mono">{t.commitment.slice(0, 14)}…</span>
                <a href={solscan(t.tx, 'tx')} target="_blank" rel="noreferrer">on-chain proof</a> <span className="muted">{ago(t.at)}</span></li>
            ))}
          </ul>
          <label className="small" style={{ fontWeight: 600 }}>Test your written-down phrase (checked on this device only)
            <input value={check} onChange={(e) => setCheck(e.target.value)} placeholder="type your 12 words" /></label>
          {checkResult === 'match' && <p className="small ok-text">✓ That phrase matches your seat.</p>}
          {checkResult === 'nomatch' && <p className="small msg">That phrase doesn't match any of your seats.</p>}
        </>
      )}
    </div>
  );
}
