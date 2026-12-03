import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { ago, short, solscan, usd } from '../api';
import * as D from '../disposable';
import type { Disposable, Balances } from '../disposable';
import { DisposableSetup, useDisposables } from '../disposableui';
import { Out } from './Bounty';
import { Reveal } from '../fx';

function WalletCard({ d, main, needMain }: { d: Disposable; main: string | null; needMain: () => void }) {
  const [bal, setBal] = useState<Balances | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [sure, setSure] = useState(false);
  const [backup, setBackup] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => D.balances(d.address).then(setBal).catch(() => {}), [d.address]);
  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [load]);

  async function run(label: string, fn: () => Promise<void>, done: string) {
    if (!main) return needMain();
    setBusy(label); setMsg('');
    try { await fn(); setMsg(done); } catch (e: any) { setMsg(e.message); } finally { setBusy(''); load(); }
  }
  const everything = () => run('all', async () => {
    const b = await D.balances(d.address);
    if (b.tokens.length || b.usdc > 0 || b.emptyAccounts > 0) await D.sweep(d, main!, 'tokens');
    await D.sweep(d, main!, 'sol');
  }, 'Everything was sent to your main wallet.');
  const empty = bal && bal.usdc === 0 && !bal.tokens.length && bal.sol < 0.0005;

  return (
    <div className="qcard dw-card">
      <div className="dw-top">
        <div>
          <span className="qk">{d.label} · made {ago(d.createdAt)}</span>
          <code title={d.address}>{short(d.address, 6)}</code>
        </div>
        <span className={d.backedUp ? 'dw-tag ok' : 'dw-tag warn'}>{d.backedUp ? 'Backed up' : 'Not backed up'}</span>
      </div>
      <div className="dw-bals">
        <div><span>USDC</span><b>{bal ? usd(bal.usdc, 2) : '…'}</b></div>
        <div><span>SOL for fees</span><b>{bal ? bal.sol.toFixed(4) : '…'}</b></div>
        <div><span>Coins held</span><b>{bal ? bal.tokens.length : '…'}</b></div>
      </div>
      {!!bal?.tokens.length && (
        <ul className="dw-tokens">
          {bal.tokens.map((t) => (
            <li key={t.mint}>
              {t.image ? <img src={t.image} alt="" /> : <span className="thumb-letter">{(t.symbol || '?')[0]}</span>}
              <div><b>{t.name || short(t.mint)}</b><span>{Math.round(t.amount).toLocaleString()} {t.symbol ? `$${t.symbol}` : ''}</span></div>
              {t.onQpad && <Link to={`/coin/${t.mint}`} className="qlink">Sell</Link>}
              <button className="qlink" disabled={!!busy} onClick={() => run(t.mint, () => D.sweep(d, main!, 'token', t.mint), 'Sent to your main wallet.')}>{busy === t.mint ? 'Sending…' : 'Send to main wallet'}</button>
            </li>
          ))}
        </ul>
      )}
      <div className="dw-actions">
        <button className="btn" disabled={!!busy || !bal || bal.usdc <= 0} onClick={() => run('usdc', () => D.sweep(d, main!, 'usdc'), 'USDC sent to your main wallet.')}>{busy === 'usdc' ? 'Sending…' : 'Withdraw USDC'}</button>
        <button className="btn" disabled={!!busy || !bal || !!empty} onClick={everything}>{busy === 'all' ? 'Sending…' : 'Withdraw everything'}</button>
        <button className="btn" onClick={() => setBackup(true)}>Back up</button>
      </div>
      {msg && <p className="small msg" style={{ marginTop: 10 }}>{msg}</p>}
      <div className="qlinks">
        <button onClick={() => { navigator.clipboard?.writeText(d.address); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? 'Copied' : 'Copy address'}</button>
        <a href={solscan(d.address)} target="_blank" rel="noreferrer">Solscan <Out /></a>
        <button className="dw-remove" onClick={() => (sure ? D.remove(d.address) : setSure(true))} onBlur={() => setSure(false)}>
          {sure ? (empty ? 'Click again to remove' : 'Not empty. Click again to remove anyway') : 'Remove from this browser'}
        </button>
      </div>
      {backup && <DisposableSetup existing={d} close={() => setBackup(false)} onReady={() => {}} />}
    </div>
  );
}

export default function Wallets() {
  const all = useDisposables();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [setup, setSetup] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const main = publicKey?.toBase58() || null;
  const restore = (text: string) => { try { const d = D.restore(text); setMsg(`Restored ${short(d.address, 6)}.`); setPaste(null); } catch (e: any) { setMsg(e.message); } };

  return (
    <div className="qpage">
      <div className="tk-head">
        <div><span className="eyebrow">Disposable wallets</span><h1>Buy without <em>exposing</em> your wallet</h1><p>Like a disposable card: pay in USDC from your main wallet, and let a throwaway wallet do the trading and hold the coins.</p></div>
        <button className="btn primary" onClick={() => setSetup(true)}>New disposable wallet</button>
      </div>

      <div className="qgrid3">
        <div className="qcard qidea"><span>01</span><b>Your wallet sends USDC</b><p>A plain transfer, plus a few cents of SOL for fees. That is the only thing your main wallet ever signs.</p></div>
        <div className="qcard qidea"><span>02</span><b>The throwaway trades</b><p>It buys and sells on Qpad and holds the coins. Its key is made in your browser and never sent anywhere.</p></div>
        <div className="qcard qidea"><span>03</span><b>Withdraw when you like</b><p>Send USDC or coins back to your main wallet at any time, then throw the wallet away.</p></div>
      </div>

      <div className="qhead" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
        <div><h2>Your <em>wallets</em></h2><p>{main ? <>Withdrawals go to your connected wallet, <span className="mono">{short(main)}</span>.</> : 'Connect your main wallet to withdraw to it.'}</p></div>
        <div className="row" style={{ gap: 16 }}>
          <button className="cx-link" onClick={() => file.current?.click()}>Restore from backup file</button>
          <button className="cx-link" onClick={() => setPaste(paste === null ? '' : null)}>Paste a private key</button>
          <input ref={file} type="file" accept="application/json,.json,.txt" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) restore(await f.text()); e.target.value = ''; }} />
        </div>
      </div>
      {paste !== null && (
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <input className="small-input" style={{ flex: 1 }} type="password" placeholder="Private key" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <button className="btn" disabled={!paste} onClick={() => restore(paste)}>Restore</button>
        </div>
      )}
      {msg && <p className="small msg" style={{ marginBottom: 12 }}>{msg}</p>}

      {all.length ? (
        <div className="qgrid2">{all.map((d) => <WalletCard key={d.address} d={d} main={main} needMain={() => setVisible(true)} />)}</div>
      ) : (
        <div className="qcard qempty dw-none">
          <div><b>No disposable wallets in this browser yet.</b><p>Make one here, or pick "Disposable wallet" when you buy a coin.</p></div>
          <button className="btn primary" onClick={() => setSetup(true)}>Create one</button>
        </div>
      )}

      <Reveal>
        <div className="qhead"><h2>Good to <em>know</em></h2></div>
        <div className="qgrid2">
          <div className="qcard qidea"><b>What it protects</b><p>Your main wallet never signs a trade or touches a coin's contract, so a bad coin or a fake site cannot reach what is in it. Only the amount you moved into the disposable wallet is ever at risk.</p></div>
          <div className="qcard qidea"><b>What it does not</b><p>The key sits in this browser. If this device or browser is compromised, whatever is inside the disposable wallet can be taken. Keep small amounts in it and withdraw when you are done.</p></div>
          <div className="qcard qidea"><b>Back it up</b><p>Clearing your browser data, or using another device, loses the wallet unless you kept the backup. The backup file also imports into Phantom or Solflare.</p></div>
          <div className="qcard qidea"><b>It is not private</b><p>The transfer from your main wallet is public on-chain, so anyone can see the two are linked. This is a safety tool, not a way to hide.</p></div>
        </div>
      </Reveal>

      {setup && <DisposableSetup close={() => setSetup(false)} onReady={() => {}} />}
    </div>
  );
}
