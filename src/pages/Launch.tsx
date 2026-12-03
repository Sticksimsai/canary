import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend } from '../api';
import { useCanary } from '../main';

export default function Launch() {
  const { state } = useCanary();
  const nav = useNavigate();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [f, setF] = useState({ name: '', symbol: '', description: '', twitter: '' });
  const [image, setImage] = useState('');
  const [preview, setPreview] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function onFile(file?: File) {
    if (!file) return;
    setPreview(URL.createObjectURL(file)); setErr(''); setBusy('uploading image…');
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
    setErr(''); setBusy('preparing…');
    try {
      const b = await api('/api/launch/build', { creator: publicKey.toBase58(), ...f, image });
      setBusy('confirm in your wallet…');
      await signAndSend(b.tx, signTransaction, { kind: 'launch', mint: b.mint });
      nav(`/coin/${b.mint}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }

  if (state?.tripped) return <div className="tripped-box">The alarm has gone off, so launches are closed.</div>;
  const closed = state && !state.configKey;
  const ready = !!image && !!f.name && !!f.symbol;

  return (
    <div className="pump-form">
      <Link to="/" className="back">[go back]</Link>
      <h1 className="pump-title">launch a new coin</h1>
      {closed && <div className="note sticker">Launches open very soon.</div>}

      <label className="pf">name
        <input value={f.name} maxLength={32} onChange={set('name')} placeholder="" />
      </label>
      <label className="pf">ticker
        <div className="ticker-input"><span>$</span><input value={f.symbol} maxLength={10} onChange={(e) => setF({ ...f, symbol: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></div>
      </label>
      <label className="pf">description
        <textarea value={f.description} maxLength={500} rows={3} onChange={set('description')} />
      </label>
      <label className="pf">image
        <div className={preview ? 'pf-drop has' : 'pf-drop'} onClick={() => document.getElementById('file')?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]); }}>
          {preview ? <img src={preview} alt="" /> : <span>drag an image here, or <u>choose a file</u><br /><small>png, jpg, gif or webp · max 4mb</small></span>}
        </div>
        <input id="file" type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      <button className="more" onClick={() => setMore(!more)}>{more ? 'hide more options ↑' : 'show more options ↓'}</button>
      {more && (
        <label className="pf">x link <span className="muted">(optional)</span>
          <input value={f.twitter} onChange={set('twitter')} placeholder="https://x.com/…" />
        </label>
      )}

      <p className="pf-tip">tip: coin data can't be changed after launch</p>
      <button className="btn primary full pf-go" disabled={!!busy || !!closed || !ready} onClick={launch}>
        {busy || (!publicKey ? 'connect wallet' : 'launch coin')}
      </button>
      {err && <p className="msg">{err}</p>}

      <div className="pf-facts">
        <div><b>free</b><span>just Solana network fees</span></div>
        <div><b>$4K → $40K</b><span>graduates to Meteora</span></div>
        <div><b>0.4%</b><span>of every trade goes to you</span></div>
      </div>
      <p className="small muted pf-foot">Every coin: no mint key, paired with USDC, liquidity locked forever, watched by <Link to="/canary">the canary</Link>.</p>
    </div>
  );
}
