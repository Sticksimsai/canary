import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWallet, Wallet } from '@solana/wallet-adapter-react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { WalletModalContext } from '@solana/wallet-adapter-react-ui';

type Phase = 'choose' | 'approve' | 'done' | 'error';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

// Shown when the browser has no wallet at all.
const GET = [
  { name: 'Phantom', url: 'https://phantom.app/download', deep: (u: string, o: string) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(o)}` },
  { name: 'Solflare', url: 'https://solflare.com/download', deep: (u: string, o: string) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(o)}` },
  { name: 'Backpack', url: 'https://backpack.app/download', deep: null },
];

/** Replaces the stock wallet-adapter modal. Same context, so every existing
 *  useWalletModal() call and the nav button open this one instead. */
export function ConnectProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  return (
    <WalletModalContext.Provider value={{ visible, setVisible }}>
      {children}
      {visible && <ConnectModal close={() => setVisible(false)} />}
    </WalletModalContext.Provider>
  );
}

function ConnectModal({ close }: { close: () => void }) {
  const { wallets, wallet, select, connect, connected } = useWallet();
  const [phase, setPhase] = useState<Phase>('choose');
  const [picked, setPicked] = useState<Wallet | null>(null);
  const [hover, setHover] = useState<Wallet | null>(null);
  const [err, setErr] = useState('');
  const [slow, setSlow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const ready = useMemo(
    () => wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable),
    [wallets],
  );
  const mobile = typeof navigator !== 'undefined' && /android|iphone|ipad/i.test(navigator.userAgent);

  const leave = useCallback(() => {
    setLeaving(true);
    window.setTimeout(close, 180);
  }, [close]);

  // Esc to close, lock page scroll, focus the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [leave]);

  // Follow the wallet the user picked: connected, or refused.
  useEffect(() => {
    if (!picked || phase !== 'approve') return;
    const a = picked.adapter;
    const ok = () => setPhase('done');
    const bad = (e: any) => {
      const m = String(e?.message || e?.error?.message || '');
      setErr(/reject|declin|denied|cancel/i.test(m) || !m ? 'You closed or declined the request.' : m);
      setPhase('error');
    };
    if (a.connected) { ok(); return; }
    a.on('connect', ok);
    a.on('error', bad);
    const t = window.setTimeout(() => setSlow(true), 9000);
    return () => { a.off('connect', ok); a.off('error', bad); window.clearTimeout(t); };
  }, [picked, phase]);

  useEffect(() => {
    if (phase !== 'done') return;
    const t = window.setTimeout(leave, 1700);
    return () => window.clearTimeout(t);
  }, [phase, leave]);

  const pick = (w: Wallet) => {
    setPicked(w); setErr(''); setSlow(false); setPhase('approve');
    if (wallet?.adapter.name === w.adapter.name) {
      if (!connected) connect().catch(() => {});
    } else {
      select(w.adapter.name); // the provider connects as soon as a wallet is selected
    }
  };
  const back = () => { setPhase('choose'); setPicked(null); setErr(''); };

  const shown = picked || hover || (ready.length === 1 ? ready[0] : null);
  const name = picked?.adapter.name || 'your wallet';
  const step = phase === 'choose' ? 1 : phase === 'done' ? 3 : 2;
  const addr = picked?.adapter.publicKey?.toBase58();

  return createPortal(
    <div className={`cx ${leaving ? 'cx-out' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div className={`cx-panel cx-${phase}`} role="dialog" aria-modal="true" aria-label="Connect a wallet" tabIndex={-1} ref={panel}>
        <div className="cx-head">
          <span className="cx-kicker">Connect</span>
          <button className="cx-close" onClick={leave} aria-label="Close">
            <svg viewBox="0 0 14 14" width="12" height="12"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.4" fill="none" /></svg>
          </button>
        </div>

        {/* The link between the wallet and Qpad, drawn as it happens */}
        <div className="cx-stage" aria-hidden="true">
          <div className="cx-node cx-node-w">
            <span className="cx-ring" />
            {shown ? <img key={shown.adapter.name} src={shown.adapter.icon} alt="" /> : <i className="cx-empty" />}
          </div>
          <div className="cx-track">
            <span className="cx-fill" />
            <b /><b /><b />
            <svg className="cx-tick" viewBox="0 0 24 24" width="26" height="26">
              <circle cx="12" cy="12" r="11" />
              <path d="M7 12.5l3.2 3.2L17 9" pathLength={1} />
            </svg>
            <svg className="cx-cross" viewBox="0 0 24 24" width="26" height="26">
              <circle cx="12" cy="12" r="11" />
              <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" />
            </svg>
          </div>
          <div className="cx-node cx-node-q">
            <span className="cx-ring" />
            <img src="/qpad-logo-96.png" alt="" />
          </div>
        </div>
        <div className="cx-labels" aria-hidden="true"><span>{shown ? shown.adapter.name : 'Your wallet'}</span><span>Qpad</span></div>

        <ol className="cx-steps">
          {['Choose', 'Approve', 'Ready'].map((s, i) => (
            <li key={s} className={i + 1 < step || phase === 'done' ? 'is-done' : i + 1 === step ? 'is-on' : ''}>
              <span>{i + 1}</span>{s}
            </li>
          ))}
        </ol>

        <div className="cx-body" key={phase}>
          {phase === 'choose' && (
            <>
              <h3>Connect a wallet</h3>
              {ready.length > 0 ? (
                <>
                  <p>Pick the wallet you want to use. It will ask you to approve.</p>
                  <div className="cx-list">
                    {ready.map((w, i) => (
                      <button key={w.adapter.name} style={{ animationDelay: `${80 + i * 55}ms` }}
                        onClick={() => pick(w)} onMouseEnter={() => setHover(w)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(w)} onBlur={() => setHover(null)}>
                        <img src={w.adapter.icon} alt="" />
                        <span>{w.adapter.name}</span>
                        <em>{w.readyState === WalletReadyState.Installed ? 'Detected' : 'Available'}</em>
                        <svg viewBox="0 0 16 16" width="13" height="13"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p>{mobile ? 'Open Qpad inside your wallet app, or install one first.' : 'No Solana wallet found in this browser. Install one, then reload this page.'}</p>
                  <div className="cx-list">
                    {GET.map((g, i) => (
                      <a key={g.name} style={{ animationDelay: `${80 + i * 55}ms` }} target="_blank" rel="noreferrer"
                        href={mobile && g.deep ? g.deep(location.href, location.origin) : g.url}>
                        <i className="cx-initial">{g.name[0]}</i>
                        <span>{g.name}</span>
                        <em>{mobile && g.deep ? 'Open in app' : 'Install'}</em>
                        <svg viewBox="0 0 16 16" width="13" height="13"><path d="M5 11l6-6M6 5h5v5" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>
                      </a>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {phase === 'approve' && (
            <>
              <h3>Approve in {name}</h3>
              <p>{name} has opened a request. Press <strong>Connect</strong> there to continue.</p>
              <div className={`cx-hint ${slow ? 'is-in' : ''}`}>Nothing popped up? Open {name} from your browser toolbar, and unlock it if it asks.</div>
              <button className="cx-link" onClick={back}>Use a different wallet</button>
            </>
          )}

          {phase === 'done' && (
            <>
              <h3>You're connected</h3>
              <p>{addr ? <span className="cx-addr">{short(addr)}</span> : name} is linked to Qpad. You can launch and trade now.</p>
            </>
          )}

          {phase === 'error' && (
            <>
              <h3>Not connected</h3>
              <p>{err}</p>
              <div className="cx-actions">
                {picked && <button className="btn" onClick={() => pick(picked)}>Try again</button>}
                <button className="cx-link" onClick={back}>Use a different wallet</button>
              </div>
            </>
          )}
        </div>

        <div className="cx-foot">Connecting only shares your address. Nothing moves until you sign it.</div>
      </div>
    </div>,
    document.body,
  );
}

/** Nav button: "Connect to launch" when signed out, address + small menu when signed in. */
export function ConnectButton() {
  const { publicKey, wallet, connecting, disconnect } = useWallet();
  const { setVisible } = React.useContext(WalletModalContext);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('touchstart', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!publicKey) {
    return (
      <button className="cbtn" onClick={() => setVisible(true)} disabled={connecting}>
        <i className={connecting ? 'cbtn-dot busy' : 'cbtn-dot'} />
        {connecting ? 'Connecting' : <><span className="long">Connect to launch</span><span className="short">Connect</span></>}
      </button>
    );
  }
  const addr = publicKey.toBase58();
  return (
    <div className="cbtn-wrap" ref={box}>
      <button className="cbtn on" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {wallet && <img src={wallet.adapter.icon} alt="" />}
        <span className="cbtn-addr">{short(addr)}</span>
        <svg viewBox="0 0 10 6" width="9" height="6" className={open ? 'up' : ''}><path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>
      </button>
      {open && (
        <div className="cbtn-menu" role="menu">
          <button role="menuitem" onClick={() => { navigator.clipboard?.writeText(addr); setCopied(true); window.setTimeout(() => setCopied(false), 1400); }}>{copied ? 'Copied' : 'Copy address'}</button>
          <a role="menuitem" href="/wallets">Disposable wallets</a>
          <button role="menuitem" onClick={() => { setOpen(false); setVisible(true); }}>Change wallet</button>
          <button role="menuitem" onClick={() => { setOpen(false); disconnect().catch(() => {}); }}>Disconnect</button>
        </div>
      )}
    </div>
  );
}
