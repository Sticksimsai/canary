import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, Coin, signAndSend, usd, short, solscan } from '../api';
import { useCanary } from '../main';
import { Progress } from './Home';
import CoinActivity from './CoinActivity';
import { PREVIEW, demoCoin } from '../demo';

export default function CoinPage() {
  const { mint = '' } = useParams();
  const { state } = useCanary();
  const { publicKey, signTransaction, signMessage } = useWallet();
  const { setVisible } = useWalletModal();
  const [coin, setCoin] = useState<Coin | null>(null);
  const [err, setErr] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [owed, setOwed] = useState<number | null>(null);
  const isCreator = !!publicKey && !!coin && publicKey.toBase58() === coin.creator;
  useEffect(() => { if (isCreator) api(`/api/creator/${publicKey!.toBase58()}`).then((r) => setOwed(r.owedUsdc)).catch(() => {}); }, [isCreator]);
  async function claim() {
    if (!publicKey || !signTransaction) return;
    setBusy(true); setMsg('');
    try { const b = await api('/api/creator/claim/build', { owner: publicKey.toBase58() }); await signAndSend(b.txs, signTransaction, { kind: 'claim' }); setMsg('Creator fees claimed.'); setOwed(0); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  const [xEdit, setXEdit] = useState<string | null>(null);
  async function saveX() {
    if (!signMessage || xEdit === null || !coin) return setMsg('Your wallet can\'t sign messages.');
    setBusy(true); setMsg('');
    try {
      const raw = xEdit.trim();
      let link = '';
      if (raw) { let u = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw; const url = new URL(u); link = 'https://x.com' + url.pathname.replace(/\/+$/, ''); }
      const ts = Date.now();
      const sig = await signMessage(new TextEncoder().encode(`qanary: set X link for ${coin.mint} to ${link || '(none)'} at ${ts}`));
      let b64 = ''; sig.forEach((c) => (b64 += String.fromCharCode(c)));
      await api(`/api/coins/${coin.mint}/x`, { twitter: raw, ts, signature: btoa(b64) });
      setXEdit(null); setMsg('X link saved.'); load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  const preview = mint === PREVIEW;
  const load = () => preview ? Promise.resolve(setCoin(demoCoin())) : api<Coin>(`/api/coins/${mint}`).then(setCoin).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [mint]);

  async function trade() {
    if (mint === PREVIEW) return setMsg('This is a preview. Launch a coin to get a real page like this.');
    if (!publicKey || !signTransaction) return setVisible(true);
    setBusy(true); setMsg('');
    try {
      const b = await api('/api/swap/build', { owner: publicKey.toBase58(), mint, side, amount });
      await signAndSend(b.txs, signTransaction, { kind: 'swap', mint });
      setMsg(side === 'buy' ? `Bought about ${Math.round(b.expectedOut).toLocaleString()} $${coin?.symbol}` : `Sold for about ${usd(b.expectedOut, 2)}`);
      setAmount(''); load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (err) return <p className="muted">{err}. <Link to="/">Back to coins</Link></p>;
  if (!coin) return <p className="muted">Loading…</p>;
  const pct = Math.round((coin.migrated ? 1 : coin.progress || 0) * 100);

  return (
    <div className={preview ? 'coin-layout is-preview' : 'coin-layout'}>
      {preview && (
        <div className="preview-bar">
          <span><b>Preview.</b> A sample token page with made-up numbers. Every coin launched on Qpad gets one like it.</span>
          <Link to="/launch" className="btn primary">Launch a coin</Link>
        </div>
      )}
      <section>
        <div className="coin-head">
          {coin.image ? <img src={coin.image} alt="" /> : <span className="thumb-letter">{(coin.symbol || "?")[0]}</span>}
          <div>
            <h1>{coin.name} <span className="tk">${coin.symbol}</span></h1>
            <div className="small muted">
              <a className="mono" href={solscan(coin.mint, 'token')} target="_blank" rel="noreferrer">{preview ? 'sample address' : short(coin.mint, 6)}</a>
              {' · '}<button className="link" onClick={() => navigator.clipboard.writeText(coin.mint)}>copy address</button>
              {' · '}created by <a className="mono" href={solscan(coin.creator)} target="_blank" rel="noreferrer">{preview ? 'a sample wallet' : short(coin.creator)}</a>
            </div>
            <div className="coin-links">
              {coin.twitter && <a className="chip" href={coin.twitter} target="_blank" rel="noreferrer">{/\/status\//.test(coin.twitter) ? 'X post' : 'X'} ↗</a>}
              {isCreator && xEdit === null && <button className="chip ghost" onClick={() => setXEdit(coin.twitter || '')}>{coin.twitter ? 'change X link' : 'add X link'}</button>}
            </div>
            {isCreator && xEdit !== null && (
              <div className="row" style={{ marginTop: 8, gap: 8 }}>
                <input className="small-input" style={{ flex: 1 }} value={xEdit} placeholder="x.com/yourcoin or a post link" onChange={(e) => setXEdit(e.target.value)} />
                <button className="btn primary" disabled={busy} onClick={saveX}>{busy ? 'sign in wallet…' : 'save'}</button>
                <button className="btn" onClick={() => setXEdit(null)}>cancel</button>
              </div>
            )}
          </div>
        </div>
        {coin.description && <p>{coin.description}</p>}
        <div className="stats">
          <div className="stat sticker"><span>Market cap</span><b>{usd(coin.marketCap)}</b></div>
          <div className="stat sticker"><span>Price</span><b>${(coin.price || 0).toPrecision(3)}</b></div>
          <div className="stat sticker"><span>USDC in pool</span><b>{usd(coin.raised)}</b></div>
          <div className="stat sticker"><span>USDC to graduate</span><b>{usd(coin.target)}</b></div>
        </div>
        <div className="curve sticker">
          <div className="row between small" style={{ marginBottom: 8 }}>
            <b>{coin.migrated ? 'Graduated to Raydium' : `${pct}% of the way to graduation`}</b>
            <span className="muted">{coin.migrated ? 'liquidity locked forever' : 'graduates at $40K market cap'}</span>
          </div>
          <Progress value={pct / 100} big />
          <div className="row between small" style={{ marginTop: 8 }}><span><b className="mono">{usd(coin.raised, 2)}</b> USDC funded</span><span className="muted">of {usd(coin.target)} to graduate</span></div>
        </div>
        <CoinActivity mint={coin.mint} supply={coin.supply || 1e9} marketCap={coin.marketCap} symbol={coin.symbol} />
        {isCreator && (
          <div className="sticker" style={{ padding: 14, marginTop: 16 }}>
            <b>You created this coin.</b> <span className="muted small">Unclaimed creator fees across your coins: {usd(owed ?? 0, 2)} USDC</span>
            <div style={{ marginTop: 8 }}><button className="btn" disabled={busy || !owed} onClick={claim}>Claim creator fees</button></div>
          </div>
        )}
        <div className="safety sticker">
          <h3>Safety checks, all built in</h3>
          <ul className="checks">
            <li>No mint key: nobody can create more ${coin.symbol}</li>
            <li>Name and image can't be changed</li>
            <li>Trades against USDC, not SOL</li>
            <li>Pool liquidity locked forever after graduation</li>
            <li>Watched by <Link to="/qubit">the Qubit</Link></li>
          </ul>
        </div>
      </section>

      <aside className="trade sticker">
        {state?.tripped ? (
          <div className="tripped-box">The Qubit has collapsed, so trading is paused. <Link to="/entangle">Check your entanglement →</Link></div>
        ) : coin.migrated ? (
          <div>
            <p>This coin graduated and now trades on Raydium.</p>
            <a className="btn primary full" href={`https://jup.ag/swap/USDC-${coin.mint}`} target="_blank" rel="noreferrer">Trade on Jupiter →</a>
          </div>
        ) : (
          <>
            <div className="tabs">
              <button className={side === 'buy' ? 'on buy' : ''} onClick={() => setSide('buy')}>Buy</button>
              <button className={side === 'sell' ? 'on sell' : ''} onClick={() => setSide('sell')}>Sell</button>
            </div>
            <label className="small" style={{ fontWeight: 600 }}>{side === 'buy' ? 'You pay (USDC)' : `You sell ($${coin.symbol})`}</label>
            <input className="amount" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            {side === 'buy' && <div className="row presets">{['5', '25', '100', '500'].map((p) => <button key={p} onClick={() => setAmount(p)}>${p}</button>)}</div>}
            <button className={`btn full ${side === 'buy' ? 'primary' : 'danger'}`} disabled={busy || !amount} onClick={trade}>
              {busy ? 'Confirm in your wallet…' : preview ? 'Preview only' : !publicKey ? 'Connect wallet' : side === 'buy' ? `Buy $${coin.symbol}` : `Sell $${coin.symbol}`}
            </button>
            {msg && <p className={msg.startsWith('Bought') || msg.startsWith('Sold') ? 'small ok-text' : 'small msg'} style={{ marginTop: 10 }}>{msg}</p>}
            <p className="small muted" style={{ marginTop: 12 }}>Fees per trade: 0.5% to the creator, 0.75% to Qpad (part of which grows the bounty), plus Raydium's fee.</p>
            <p className="small"><Link to="/entangle">Entangled your wallet yet?</Link></p>
          </>
        )}
      </aside>
    </div>
  );
}
