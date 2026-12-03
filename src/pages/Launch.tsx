import { useEffect, useState } from 'react';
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
  const [f, setF] = useState({ name: '', symbol: '', twitter: '', devBuy: '' });
  const [image, setImage] = useState('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  // The connected wallet's USDC, so a dev buy it cannot afford is caught before signing.
  const [usdcBal, setUsdcBal] = useState<number | null>(null);
  useEffect(() => {
    setUsdcBal(null);
    if (!publicKey) return;
    let live = true;
    const load = () => api<{ usdc: number }>(`/api/disposable/${publicKey.toBase58()}`).then((b) => live && setUsdcBal(b.usdc)).catch(() => {});
    load(); const t = setInterval(load, 20_000);
    return () => { live = false; clearInterval(t); };
  }, [publicKey?.toBase58()]);
  // When the wallet is short of USDC for the dev buy, price the SOL it would take to cover the gap.
  const [swapQ, setSwapQ] = useState<{ sol: number; solMax: number } | null>(null);
  const devAmt = Number(f.devBuy) || 0;
  const gap = usdcBal !== null && devAmt > usdcBal ? Math.ceil((devAmt - usdcBal) * 100) / 100 : 0;
  useEffect(() => {
    setSwapQ(null);
    if (!(gap > 0)) return;
    let live = true;
    const t = setTimeout(() => api<{ sol: number; solMax: number }>(`/api/usdc-swap/quote?usdc=${gap}`).then((q) => live && setSwapQ(q)).catch(() => {}), 400);
    return () => { live = false; clearTimeout(t); };
  }, [gap]);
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
      if (gap > 0) {
        // Step 1: swap just enough SOL to USDC for the dev buy. Step 2: the launch itself.
        setBusy('Step 1 of 2 · approve the SOL to USDC swap…');
        const sw = await api('/api/usdc-swap/build', { owner: publicKey.toBase58(), usdc: gap });
        await signAndSend(sw.txs, signTransaction, { kind: 'usdc-swap' });
        setBusy('Step 1 of 2 · swap done, checking your USDC…');
        for (let i = 0; i < 12; i++) {
          const bal = await api<{ usdc: number }>(`/api/disposable/${publicKey.toBase58()}`).catch(() => null);
          if (bal) { setUsdcBal(bal.usdc); if (bal.usdc >= devAmt) break; }
          await new Promise((ok) => setTimeout(ok, 1500));
        }
        setBusy('Step 2 of 2 · preparing your launch…');
      }
      const b = await api('/api/launch/build', { creator: publicKey.toBase58(), ...f, image });
      setBusy(gap > 0 ? 'Step 2 of 2 · approve the launch…' : 'confirm in your wallet…');
      await signAndSend(b.txs, signTransaction, { kind: 'launch', mint: b.mint });
      nav(`/coin/${b.mint}`);
    } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  }

  if (state?.tripped) return <div className="narrow"><div className="tripped-box">The Qubit has collapsed, so launches are closed.</div></div>;
  const paused = !!(state as any)?.launchesPaused;
  const closed = (state && !state.configKey) || paused;
  const ready = !!image && !!f.name && !!f.symbol;
  const typed = !!(f.name || f.symbol || preview);
  const show = { name: f.name || 'your coin', symbol: f.symbol || 'TICKER', description: '', image: preview };
  const dev = Number(f.devBuy) || 0;
  const xOk = !f.twitter || /^(https?:\/\/)?(www\.)?(x|twitter)\.com\/.+/i.test(f.twitter.trim());
  const short$ = usdcBal !== null && dev > usdcBal; // dev buy is bigger than the wallet's USDC
  const missing = [!f.name && 'a name', !f.symbol && 'a ticker', !image && 'an image'].filter(Boolean) as string[];

  return (
    <div className="launch-wrap">
      {paused && <div className="pause-bar"><b>Launches are paused for now.</b> Coins already launched keep trading as normal.</div>}
      <div className="pump-form">
        <Link to="/" className="back">← Back to Explore</Link>
        <h1 className="pump-title">Launch a <em>new</em> coin</h1>
        {closed && <div className="note sticker">Launches open very soon.</div>}

        <section className="lstep">
          <header><i>1</i><div><b>Your coin</b><span>Permanent once launched.</span></div></header>
          <div className="ident">
            <div className={preview ? 'pf-drop sq has' : 'pf-drop sq'} onClick={() => document.getElementById('file')?.click()}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]); }}>
              {preview ? <img src={preview} alt="" /> : <span><u>Add image</u><br /><small>png, jpg, gif, webp<br />max 4mb</small></span>}
            </div>
            <input id="file" type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="ident-fields">
              <label className="pf">name
                <input value={f.name} maxLength={32} onChange={set('name')} placeholder="Post Quantum Coin" />
              </label>
              <label className="pf">ticker
                <div className="ticker-input"><span>$</span><input value={f.symbol} maxLength={10} placeholder="PQC" onChange={(e) => setF({ ...f, symbol: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} /></div>
              </label>
            </div>
          </div>
        </section>

        <section className="lstep">
          <header><i>2</i><div><b>Links</b><span>Shown on the coin page and in its metadata.</span></div></header>
          <label className="pf"><span className="pf-l">X <em>optional, you can add or change it later</em></span>
            <div className={xOk ? 'ticker-input' : 'ticker-input bad'}><span className="xi">𝕏</span><input value={f.twitter} onChange={set('twitter')} placeholder="x.com/yourcoin or a post link" /></div>
            {!xOk && <small className="pf-help" style={{ color: 'var(--red)' }}>That doesn't look like an x.com link.</small>}
          </label>
          <label className="pf"><span className="pf-l">Website <em>set for you</em></span>
            <div className="locked-field"><span className="mono">{location.host}/coin/&lt;your coin&gt;</span><span className="lock">locked</span></div>
            <small className="pf-help">Always the coin's own page on Qpad, so the link can't be swapped for a scam site.</small>
          </label>
        </section>

        <section className="lstep">
          <header><i>3</i><div><b>Dev buy</b><span>Optional. Bought inside your launch, so nobody gets in before you.</span></div></header>
          <div className="presets dev">
            {[0, 25, 100, 250, 500].map((v) => (
              <button key={v} type="button" className={dev === v ? 'on' : ''} onClick={() => setF({ ...f, devBuy: v ? String(v) : '' })}>{v ? `$${v}` : 'None'}</button>
            ))}
          </div>
          <div className="ticker-input"><input inputMode="decimal" value={f.devBuy} placeholder="0" onChange={(e) => setF({ ...f, devBuy: e.target.value.replace(/[^0-9.]/g, '') })} /><span>USDC</span></div>
          {publicKey && usdcBal !== null && (
            <p className={short$ ? 'dev-bal swap' : 'dev-bal'}>
              {short$
                ? <>Your wallet has {usdcBal.toFixed(2)} USDC. Qpad will first swap <b>{swapQ ? `about ${swapQ.sol.toFixed(3)} SOL` : 'some SOL'}</b> into the {gap.toFixed(2)} USDC you are short, then launch. Two approvals in your wallet.</>
                : `Your wallet has ${usdcBal.toFixed(2)} USDC. The dev buy is paid in USDC.`}
            </p>
          )}
          <div className="dev-est">
            {dev > 0
              ? <><div><span>You get about</span><b>{(devTokens(dev) / 1e6).toFixed(1)}M ${f.symbol || 'TICKER'}</b></div><div><span>Share of supply</span><b>{(devTokens(dev) / 1e7).toFixed(2)}%</b></div><div><span>Market cap after</span><b>${Math.round(4000 * Math.pow(1 + (dev * 0.985) / 4444, 2)).toLocaleString()}</b></div></>
              : <div><span>No dev buy</span><b>The coin starts at a $4,000 market cap with nothing held by you.</b></div>}
          </div>
        </section>

        <section className="lstep last">
          <header><i>4</i><div><b>Launch</b><span>One approval in your wallet.</span></div></header>
          <ul className="review">
            <li><span>Pair</span><b>USDC</b></li>
            <li><span>Supply</span><b>1,000,000,000, fixed</b></li>
            <li><span>Cost</span><b>{dev > 0 ? `$${dev.toLocaleString()} USDC dev buy + network fees` : 'Network fees only'}</b></li>
            <li><span>You earn</span><b>0.5% of every trade</b></li>
          </ul>
          <button className="btn primary full pf-go" disabled={!!busy || !!closed || (!!publicKey && (!ready || !xOk))} onClick={launch}>
            {busy || (paused ? 'Launches are paused' : !publicKey ? 'Connect wallet' : !ready ? `Add ${missing.join(', ')}` : short$ ? 'Swap SOL to USDC, then launch' : 'Launch coin')}
          </button>
          {err && <p className="msg">{err}</p>}
        </section>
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
                  {dev > 0 && <p className="desc">dev holds about {(devTokens(dev) / 1e7).toFixed(2)}%</p>}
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
