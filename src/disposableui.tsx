import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as D from './disposable';
import type { Disposable } from './disposable';

export function useDisposables() {
  const [all, setAll] = useState<Disposable[]>(() => D.list());
  useEffect(() => {
    const sync = () => setAll(D.list());
    const off = D.onChange(sync);
    window.addEventListener('storage', sync);
    return () => { off(); window.removeEventListener('storage', sync); };
  }, []);
  return all;
}

/** Create → back up → ready. Backing up is required before the wallet can be used. */
export function DisposableSetup({ existing, close, onReady }: { existing?: Disposable | null; close: () => void; onReady: (d: Disposable) => void }) {
  const [d, setD] = useState<Disposable | null>(existing || null);
  const [phase, setPhase] = useState<'intro' | 'backup' | 'ready'>(existing ? 'backup' : 'intro');
  const [saved, setSaved] = useState(false);
  const [agree, setAgree] = useState(false);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [close]);

  const make = () => {
    if (!D.storageWorks()) return setErr('This browser is blocking storage (private mode?), so a disposable wallet cannot be kept here.');
    try { setD(D.create()); setPhase('backup'); } catch (e: any) { setErr(e.message); }
  };
  const step = phase === 'intro' ? 1 : phase === 'backup' ? 2 : 3;

  return createPortal(
    <div className="cx" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={`cx-panel ${phase === 'ready' ? 'cx-done' : ''}`} role="dialog" aria-modal="true" aria-label="Disposable wallet">
        <div className="cx-head">
          <span className="cx-kicker">Disposable wallet</span>
          <button className="cx-close" onClick={close} aria-label="Close"><svg viewBox="0 0 14 14" width="12" height="12"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.4" fill="none" /></svg></button>
        </div>
        <ol className="cx-steps" style={{ marginTop: 16 }}>
          {['Create', 'Back up', 'Ready'].map((s, i) => <li key={s} className={i + 1 < step || phase === 'ready' ? 'is-done' : i + 1 === step ? 'is-on' : ''}><span>{i + 1}</span>{s}</li>)}
        </ol>
        <div className="cx-body" key={phase}>
          {phase === 'intro' && (<>
            <h3>Buy without exposing your wallet</h3>
            <p>Like a disposable card. Your main wallet sends plain USDC to a throwaway wallet, and the throwaway does the trading and holds the coins.</p>
            <ul className="dw-points">
              <li>Your main wallet only ever signs a simple USDC transfer.</li>
              <li>The most you can lose is what you put in the disposable wallet.</li>
              <li>Its key is made and kept in this browser. Qpad never sees it.</li>
            </ul>
            {err && <p className="small msg">{err}</p>}
            <button className="btn primary full" onClick={make}>Create a disposable wallet</button>
          </>)}
          {phase === 'backup' && d && (<>
            <h3>Save the backup</h3>
            <p>This wallet lives in this browser only. Without the backup, clearing your browser data or losing this device loses whatever it holds.</p>
            <div className="dw-backup">
              <button className="btn full" onClick={() => { D.downloadBackup(d); setSaved(true); }}>{saved ? 'Backup downloaded' : 'Download backup file'}</button>
              <button className="cx-link" onClick={() => { setShow((s) => !s); setSaved(true); }}>{show ? 'Hide private key' : 'Or show the private key to copy'}</button>
              {show && <code className="dw-key">{D.privateKey(d)}</code>}
            </div>
            <label className="dw-check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I saved it somewhere safe. I understand Qpad cannot recover it for me.</span></label>
            <button className="btn primary full" disabled={!saved || !agree} onClick={() => { D.markBackedUp(d.address); setPhase('ready'); }}>Continue</button>
          </>)}
          {phase === 'ready' && d && (<>
            <h3>It's ready</h3>
            <p><span className="cx-addr">{d.address.slice(0, 6)}…{d.address.slice(-6)}</span> is your disposable wallet. Choose it when you buy, and manage it any time under Wallets.</p>
            <button className="btn primary full" onClick={() => { onReady({ ...d, backedUp: true }); close(); }}>Done</button>
          </>)}
        </div>
        <div className="cx-foot">Anyone with the backup can spend what is in this wallet. Keep it private.</div>
      </div>
    </div>,
    document.body,
  );
}
