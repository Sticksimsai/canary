import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, solscan, ago } from '../api';
import { newPhrase, commitmentFor, isValidPhrase } from '../lifeboat';
import { useCanary } from '../main';
import { BootText } from '../fx';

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
      const r = await signAndSend(b.tx, signTransaction, { kind: 'lifeboat', owner: wallet, commitment });
      setMsg('Ticket registered on-chain.');
      setTickets([...tickets, { wallet, commitment, tx: r.signature, at: Date.now() }]);
      setPhrase(''); setSaved(false);
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  const checkResult = wallet && check && isValidPhrase(check)
    ? tickets.some((t) => t.commitment === commitmentFor(wallet, check)) ? 'match' : 'nomatch' : '';

  return (
    <div className="narrow wide">
      <h1><BootText text="Lifeboat" /></h1>
      {state?.tripped
        ? <div className="tripped-box">The alarm has tripped. Keep your phrase safe and offline. Claims open through the Canary program; never type your phrase into any other site.</div>
        : <p className="lede">If a quantum computer ever breaks Solana wallets, a wallet signature stops proving anything. Your lifeboat ticket still does.</p>}

      <ol className="flow">
        <li>We generate a 12-word secret phrase in your browser. It never leaves your device.</li>
        <li>Your wallet signs a tiny on-chain note containing only a SHA-256 hash of your wallet address plus that phrase.</li>
        <li>If the tripwire fires, you prove you're the real owner by revealing the phrase. Hashes like this aren't known to be breakable by quantum computers, so an attacker who cracked your wallet still can't produce it.</li>
      </ol>
      <p className="small muted">The ticket is a timestamped proof registered before any attack. Registering costs only the network fee. It's separate from your wallet's seed phrase: don't reuse either.</p>

      {!wallet ? (
        <button className="btn primary" onClick={() => setVisible(true)}>Connect wallet</button>
      ) : (
        <div className="form">
          {!phrase ? (
            <button className="btn primary" onClick={() => setPhrase(newPhrase())}>Generate my secret phrase</button>
          ) : (
            <>
              <div className="phrase card">{phrase.split(' ').map((w, i) => <span key={i}><i>{i + 1}</i>{w}</span>)}</div>
              <div className="row">
                <button className="btn" onClick={() => navigator.clipboard.writeText(phrase)}>Copy</button>
                <button className="btn" onClick={() => setPhrase(newPhrase())}>New phrase</button>
              </div>
              <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
                I've written this down offline. If I lose it, my lifeboat ticket is useless.</label>
              <button className="btn primary full" disabled={!saved || busy} onClick={register}>{busy ? 'Confirm in wallet…' : 'Register lifeboat ticket'}</button>
            </>
          )}
          {msg && <p className="small msg">{msg}</p>}
        </div>
      )}

      {wallet && tickets.length > 0 && (
        <>
          <h3>Your tickets</h3>
          <ul className="tickets">
            {tickets.map((t) => (
              <li key={t.tx}><span className="mono">{t.commitment.slice(0, 16)}…</span>
                <a href={solscan(t.tx, 'tx')} target="_blank" rel="noreferrer">on-chain</a> <span className="muted">{ago(t.at)}</span></li>
            ))}
          </ul>
          <label className="small">Test your saved phrase (checked locally, never sent)
            <input value={check} onChange={(e) => setCheck(e.target.value)} placeholder="twelve words…" /></label>
          {checkResult === 'match' && <p className="small ok-text">✓ This phrase matches one of your tickets.</p>}
          {checkResult === 'nomatch' && <p className="small msg">This phrase doesn't match any of your tickets.</p>}
        </>
      )}
    </div>
  );
}
