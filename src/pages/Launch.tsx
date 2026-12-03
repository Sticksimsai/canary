import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend } from '../api';
import { useCanary } from '../main';
import { Progress } from './Home';
import { HowFlow, Still } from '../fx';

// Qpad curve: ~1.111B virtual tokens against ~4,444 virtual USDC; fees ~1.5% come off the buy.
const devTokens = (usdc: number) => { const vA = 1.111e9, vB = 4444, x = usdc * 0.985; return x > 0 ? (vA * x) / (vB + x) : 0; };

export default function Launch() {
  const { state } = useCanary();
  const nav = useNavigate();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [f, setF] = useState({ name: '', symbol: '', description: '', twitter: '', devBuy: '' });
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
      let r = await fetch('/api/upload', { method: 'POST', body: fd });
      if (r.status >= 502) { await new Promise((ok) => setTimeout(ok, 2500)); r = await fetch('/api/upload', { method: 'POST', body: fd }); }
      const d = await r.json().catch(() => ({ error: 'The server is restarting. Try the image again in a few seconds.' }));
      if (!r.ok || !d.url) throw new Error(d.error || 'Upload failed, try again.');
      setImage(d.url);
    } catch (e: any) { setErr(e.message); setPreview(''); } finally { setBusy(''); }
  }

  async function launch() {
    if (!publicKey || !signTransaction) return setVisible(true);
    setErr(''); setBusy('preparing…');
    try {
      const b = await api('/api/launch/build', { creator: publicKey.toBase58(), ...f, image });
      setBusy('confirm in your wallet…');
      await signAndSend(b.txs, signTransaction, { kind: 'launch', mint: b.mint });
      nav(`/coin/${b.mint}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }

  if (state?.tripped) return <div className="tripped-box">The alarm has gone off, so launches are closed.</div>;
  const closed = state && !state.configKey;
  const ready = !!image && !!f.name && !!f.symbol;
  const typed = !!(f.name || f.symbol || preview);
  const show = { name: f.name || 'your coin', symbol: f.symbol || 'TICKER', description: f.description, image: preview };

  return (
    <div className="launch-wrap">
      <div className="pump-form">
        <Link to="/" className="back">← Back to Explore</Link>
        <h1 className="pump-title">Launch a <em>new</em> coin</h1>
        {closed && <div className="note sticker">Launches open very soon.</div>}

        <label className="pf">name
          <input value={f.name} maxLength={32} onChange={set('name')} placeholder="Post Quantum Coin" />
        </label>
        <label className="pf">ticker
          <div className="ticker-input"><span>$</span><input value={f.symbol} maxLength={10} placeholder="PQC" onChange={(e) => setF({ ...f, symbol: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></div>
        </label>
        <label className="pf"><span className="pf-l">description <em>optional</em></span>
          <textarea value={f.description} maxLength={500} rows={3} onChange={set('description')} placeholder="what's the story?" />
        </label>
        <label className="pf">image
          <div className={preview ? 'pf-drop has' : 'pf-drop'} onClick={() => document.getElementById('file')?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]); }}>
            {preview ? <img src={preview} alt="" /> : <span>drag an image here, or <u>choose a file</u><br /><small>png, jpg, gif or webp · max 4mb</small></span>}
          </div>
          <input id="file" type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>

        <label className="pf"><span className="pf-l">dev buy <em>optional</em></span>
          <div className="ticker-input"><input inputMode="decimal" value={f.devBuy} placeholder="0" onChange={(e) => setF({ ...f, devBuy: e.target.value.replace(/[^0-9.]/g, '') })} /><span>USDC</span></div>
          <small className="pf-help">{Number(f.devBuy) > 0
            ? <>You'd get about {(devTokens(Number(f.devBuy)) / 1e6).toFixed(1)}M ${f.symbol || 'TICKER'} ({(devTokens(Number(f.devBuy)) / 1e7).toFixed(1)}% of supply), bought as part of your launch.</>
            : 'Buy your own coin as part of the launch. Leave empty to skip.'}</small>
        </label>

        <button className="more" onClick={() => setMore(!more)}>{more ? 'hide more options ↑' : 'show more options ↓'}</button>
        {more && (
          <>
            <label className="pf"><span className="pf-l">x link <em>optional</em></span>
              <input value={f.twitter} onChange={set('twitter')} placeholder="https://x.com/yourcoin" />
            </label>
            <label className="pf"><span className="pf-l">website <em>set for you</em></span>
              <div className="locked-field"><span className="mono">{location.host}/coin/&lt;your coin&gt;</span><span className="lock">locked</span></div>
              <small className="pf-help">Every coin's website points to its own page on Qpad, so links can't be swapped for scam sites.</small>
            </label>
          </>
        )}

        <p className="pf-tip">tip: name, ticker and image can't be changed after launch</p>
        <button className="btn primary full pf-go" disabled={!!busy || !!closed || !ready} onClick={launch}>
          {busy || (!publicKey ? 'connect wallet' : 'launch coin')}
        </button>
        {err && <p className="msg">{err}</p>}
        <p className="small muted pf-foot">Free to launch, just Solana network fees. You earn 0.5% of every trade on your coin.</p>
      </div>

      <aside className="launch-side">
        {!typed ? (
          <div className="launch-art">
            <Still name="coin" />
            <div className="cap"><b>Struck once, never again</b><span>Fixed supply, paired with USDC, liquidity locked at graduation, watched by the Qubit.</span></div>
          </div>
        ) : (
          <>
            <div className="side-label">live preview</div>
            <div className="preview-card sticker">
              <div className="pc-top">
                <div className="pc-img">{show.image ? <img src={show.image} alt="" /> : <span>image</span>}</div>
                <div className="pc-info">
                  <div className="by">created by you · just now</div>
                  <div className="mcap">market cap: $4,000</div>
                  <div className="nm"><b>{show.name}</b> <span className="mono">(${show.symbol})</span></div>
                  {show.description && <p className="desc">{show.description}</p>}
                </div>
              </div>
              <Progress value={0.03} />
              <div className="pc-tags"><span>USDC pair</span><span>no mint key</span><span>LP locked</span><span>Qubit-watched</span></div>
            </div>
          </>
        )}

        <div className="side-label">how it works</div>
        <div className="how-card sticker">
          <HowFlow vertical />
        </div>
      </aside>
    </div>
  );
}
