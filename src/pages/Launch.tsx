import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend } from '../api';
import { useCanary } from '../main';
import { Progress } from './Home';

export default function Launch() {
  const { state } = useCanary();
  const nav = useNavigate();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [f, setF] = useState({ name: '', symbol: '', description: '', twitter: '' });
  const [image, setImage] = useState('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function onFile(file?: File) {
    if (!file) return;
    setPreview(URL.createObjectURL(file)); setErr(''); setBusy('Uploading image…');
    try {
      const fd = new FormData(); fd.append('image', file);
      const r = await fetch('/api/upload', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setImage(d.url);
    } catch (e: any) { setErr(e.message); setPreview(''); } finally { setBusy(''); }
  }

  async function launch() {
    if (!publicKey || !signTransaction) return setVisible(true);
    setErr(''); setBusy('Preparing…');
    try {
      const b = await api('/api/launch/build', { creator: publicKey.toBase58(), ...f, image });
      setBusy('Confirm in your wallet…');
      await signAndSend(b.tx, signTransaction, { kind: 'launch', mint: b.mint });
      nav(`/coin/${b.mint}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }

  if (state?.tripped) return <div className="tripped-box">The alarm has gone off, so launches are closed.</div>;
  const closed = state && !state.platformReady;
  const ready = !!image && !!f.name && !!f.symbol;

  return (
    <div className="launch-layout">
      <div>
        <h1>Launch a coin</h1>
        <p className="lede" style={{ margin: '12px 0 0' }}>Takes about a minute. Free apart from a few cents of Solana fees.</p>
        {closed && <div className="note sticker">Launches open very soon. Check back shortly.</div>}
        <div className="form">
          <label>1. Picture
            <div className="drop" onClick={() => document.getElementById('file')?.click()}>
              {preview ? <img src={preview} alt="" /> : <span>Click to add an image (PNG, JPG, GIF · max 4MB)</span>}
            </div>
            <input id="file" type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <label>2. Name<input value={f.name} maxLength={32} onChange={set('name')} placeholder="e.g. Tweety Coin" /></label>
          <label>3. Ticker<input value={f.symbol} maxLength={10} onChange={set('symbol')} placeholder="e.g. TWEET" /></label>
          <label>4. Description <span className="muted">(optional)</span><textarea value={f.description} maxLength={500} rows={3} onChange={set('description')} /></label>
          <label>5. X link <span className="muted">(optional)</span><input value={f.twitter} onChange={set('twitter')} placeholder="https://x.com/…" /></label>
          <button className="btn primary full" disabled={!!busy || !!closed || !ready} onClick={launch}>
            {busy || (!publicKey ? 'Connect wallet to launch' : ready ? 'Launch it 🚀' : 'Add a picture, name and ticker')}
          </button>
          {err && <p className="msg">{err}</p>}
          <p className="small muted">Every coin starts at a $4K market cap and graduates to a Raydium pool at $40K, paired with USDC. Launches run on Raydium LaunchLab. You earn half of the 1% trading fee.</p>
        </div>
      </div>

      <div className="preview">
        <div className="hand-note">your coin will look like this ↓</div>
        <div className="coin-card sticker">
          <div className="coin-img">
            {preview ? <img src={preview} alt="" /> : <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 48 }}>🐤</div>}
            <span className="chip">just now</span>
          </div>
          <div className="coin-name">{f.name || 'Your coin'} <span>${(f.symbol || 'TICKER').toUpperCase()}</span></div>
          <div className="coin-meta"><span>Market cap <b>$4,000</b></span><span>0%</span></div>
          <Progress value={0.02} />
        </div>
        <ul className="checks small" style={{ marginTop: 16 }}>
          <li>No mint key</li><li>Paired with USDC</li><li>Liquidity locked forever</li><li>Watched by <Link to="/canary">the canary</Link></li>
        </ul>
      </div>
    </div>
  );
}
