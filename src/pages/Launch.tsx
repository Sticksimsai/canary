import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend } from '../api';
import { useCanary } from '../main';
import { BootText } from '../fx';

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
    setErr(''); setBusy('Building launch…');
    try {
      const b = await api('/api/launch/build', { creator: publicKey.toBase58(), ...f, image });
      setBusy('Confirm in your wallet…');
      await signAndSend(b.tx, signTransaction, { kind: 'launch', mint: b.mint });
      nav(`/coin/${b.mint}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }

  if (state?.tripped) return <div className="tripped-box">The canary has tripped. Launches are closed.</div>;
  const closed = state && !state.configKey;
  return (
    <div className="narrow">
      <h1><BootText text="Launch a coin" /></h1>
      <p className="muted">Free to launch apart from network fees. Starts at a $4K market cap and graduates to Meteora at $40K, paired with USDC.</p>
      {closed && <div className="note card">Launches open as soon as the platform config is live.</div>}
      <div className="form">
        <label>Image
          <div className="drop notch" onClick={() => document.getElementById('file')?.click()}>
            {preview ? <img src={preview} alt="" /> : <span>Click to upload (PNG, JPG, GIF, WebP · max 4MB)</span>}
          </div>
          <input id="file" type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <label>Name<input value={f.name} maxLength={32} onChange={set('name')} placeholder="Canary Coin" /></label>
        <label>Ticker<input value={f.symbol} maxLength={10} onChange={set('symbol')} placeholder="CNRY" /></label>
        <label>Description<textarea value={f.description} maxLength={500} rows={3} onChange={set('description')} /></label>
        <label>X link (optional)<input value={f.twitter} onChange={set('twitter')} placeholder="https://x.com/…" /></label>
        <div className="badge-box card small">
          Every launch gets the quantum badge automatically: no mint key, immutable metadata, USDC pair, and 100% of graduated liquidity permanently locked.
        </div>
        <button className="btn primary full" disabled={!!busy || !!closed || !image || !f.name || !f.symbol} onClick={launch}>
          {busy || (publicKey ? 'Launch' : 'Connect wallet to launch')}
        </button>
        {err && <p className="msg">{err}</p>}
        <p className="small muted">After launching, <Link to="/lifeboat">get your lifeboat ticket</Link>.</p>
      </div>
    </div>
  );
}
