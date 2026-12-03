import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, usd, solscan } from '../api';
import { useCanary } from '../main';

type Info = {
  platform: { id: string; exists: boolean; name?: string | null; feeRate?: number; creatorFeeRate?: number; unclaimedUsdc?: number; claimWallet?: string | null } | null;
  keeper: Keeper;
  usdcConfig: { id: string; index: number; tradeFeeRate: number; minFundRaisingUsdc: number } | null;
  cpmm: { id: string; index: number; tradeFeeRate: number }[];
  fees: { platform: number; creator: number }; lp: { platformScale: number; burnScale: number }; raiseUsdc: number;
};
type Keeper = {
  address: string; share: number; everyMinutes: number; minUsdc: number; sol: number; fedTotal: number; forwardedTotal: number;
  nextRunAt: number | null; lastRun: { at: number; fed?: number; forwarded?: number; skipped?: string; error?: string; splitTx?: string } | null;
};
const pct = (ppm?: number) => ppm === undefined ? '—' : `${(ppm / 10000).toFixed(2)}%`;

export default function Admin() {
  const { state, refresh } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [info, setInfo] = useState<Info | null>(null);
  const [cp, setCp] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const wallet = publicKey?.toBase58();
  const isAdmin = !!wallet && wallet === state?.adminWallet;

  const load = () => api<Info>('/api/admin/info').then((i) => {
    setInfo(i);
    if (!cp && i.cpmm.length) setCp((i.cpmm.find((c) => c.tradeFeeRate === 2500) || i.cpmm[0]).id);
  }).catch((e) => setMsg(e.message));
  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);

  async function run(path: string, body: object, kind: string, done: string) {
    if (!signTransaction) return;
    setBusy(true); setMsg('');
    try {
      const b = await api(path, { admin: wallet, ...body });
      await signAndSend(b.txs, signTransaction, { kind });
      setMsg(done); refresh(); load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (!state) return <p className="muted">Loading…</p>;
  if (!wallet) return <div className="narrow"><h1>Admin</h1><button className="btn primary" onClick={() => setVisible(true)}>Connect platform wallet</button></div>;
  if (!state.adminWallet) return <div className="narrow"><h1>Admin</h1><p>Set ADMIN_WALLET on the server first.</p></div>;
  if (!isAdmin) return <div className="narrow"><h1>Admin</h1><p className="muted">This wallet isn't the platform wallet.</p></div>;

  const p = info?.platform;
  return (
    <div className="narrow">
      <h1>Admin</h1>
      {!info ? <p className="muted">Reading LaunchLab…</p> : (
        <>
          <h3>1 · Qpad platform on Raydium LaunchLab</h3>
          {!info.usdcConfig && <div className="tripped-box">Raydium's USDC LaunchLab config wasn't found. Launches can't use USDC until it exists.</div>}
          {p?.exists ? (
            <div className="sticker" style={{ padding: 14 }}>
              <p style={{ margin: 0 }}>Live: <a className="mono" href={solscan(p.id)} target="_blank" rel="noreferrer">{p.id}</a></p>
              <p className="small muted" style={{ margin: '6px 0 0' }}>Platform fee {pct(p.feeRate)} · creator fee {pct(p.creatorFeeRate)} · Raydium fee {pct(info.usdcConfig?.tradeFeeRate)}</p>
              {p.name === 'Qpad' ? (
                <p className="small muted" style={{ margin: '10px 0 0' }}>On-chain name: Qpad · fees are claimed by the keeper wallet.</p>
              ) : (<>
              <p className="small muted" style={{ margin: '10px 0 0' }}>The platform was created under the old name. This sets its on-chain name to Qpad, its website to this domain and its image to the new logo. Three small transactions; the platform ID and fees stay the same.</p>
              <button className="btn" style={{ marginTop: 10 }} disabled={busy}
                onClick={() => run('/api/admin/platform/rebrand/build', {}, 'rebrand', 'Platform renamed to Qpad on-chain.')}>Rename platform to Qpad</button>
              </>)}
            </div>
          ) : (
            <>
              <ul className="small" style={{ paddingLeft: 18 }}>
                <li>USDC curve: $4K → $40K market cap (raises about {usd(info.raiseUsdc)} USDC)</li>
                <li>Platform fee {pct(info.fees.platform)} · creator fee {pct(info.fees.creator)} · plus Raydium's {pct(info.usdcConfig?.tradeFeeRate)}</li>
                <li>At graduation: {info.lp.burnScale / 10000}% of LP burned, {info.lp.platformScale / 10000}% kept by you as a locked fee position</li>
              </ul>
              <label className="small" style={{ fontWeight: 700 }}>Graduated pool fee (Raydium CPMM)
                <select value={cp} onChange={(e) => setCp(e.target.value)} style={{ display: 'block', marginTop: 6, width: '100%' }}>
                  {info.cpmm.map((c) => <option key={c.id} value={c.id}>{pct(c.tradeFeeRate)} (config #{c.index})</option>)}
                </select>
              </label>
              <button className="btn primary" style={{ marginTop: 12 }} disabled={busy || !cp || !info.usdcConfig}
                onClick={() => run('/api/admin/platform/build', { cpConfigId: cp }, 'platform', 'Platform created. Launches are open.')}>
                {busy ? 'Confirm in wallet…' : 'Create Qpad platform'}
              </button>
            </>
          )}

          <h3>2 · Keeper (automatic fees)</h3>
          {(() => {
            const k = info.keeper;
            const pointed = p?.exists && p.claimWallet === k.address;
            const low = k.sol < 0.01;
            return (
              <div className="sticker" style={{ padding: 14 }}>
                <p className="small" style={{ margin: 0 }}>
                  Every {k.everyMinutes} minutes the keeper claims platform fees, sends <b>{k.share}%</b> to the Qubit's bounty and forwards the rest to this wallet. It only ever holds one claim at a time.
                </p>
                <p className="small" style={{ margin: '10px 0 0' }}>Keeper wallet: <a className="mono" href={solscan(k.address)} target="_blank" rel="noreferrer">{k.address}</a></p>
                <p className="small" style={{ margin: '4px 0 0' }}>
                  Gas: <b style={{ color: low ? '#d83b3b' : undefined }}>{k.sol.toFixed(4)} SOL</b>{low && ' · send it about 0.02 SOL so it can pay network fees'}
                </p>
                <p className="small muted" style={{ margin: '4px 0 0' }}>
                  Unclaimed now: {usd(p?.unclaimedUsdc ?? 0, 2)} · fed to the Qubit so far: {usd(k.fedTotal, 2)} · forwarded to you: {usd(k.forwardedTotal, 2)}
                </p>
                {k.lastRun && <p className="small muted" style={{ margin: '4px 0 0' }}>
                  Last run {new Date(k.lastRun.at).toLocaleString()}: {k.lastRun.error ? `error: ${k.lastRun.error}` : k.lastRun.skipped ? k.lastRun.skipped : <>fed {usd(k.lastRun.fed ?? 0, 2)}, forwarded {usd(k.lastRun.forwarded ?? 0, 2)}{k.lastRun.splitTx && <> · <a href={solscan(k.lastRun.splitTx, 'tx')} target="_blank" rel="noreferrer">tx</a></>}</>}
                </p>}
                {p?.exists && !pointed && (
                  <button className="btn primary" style={{ marginTop: 10 }} disabled={busy}
                    onClick={() => run('/api/admin/keeper/point/build', {}, 'keeper', 'Platform fees now go to the keeper.')}>Send platform fees to the keeper</button>
                )}
                <button className="btn" style={{ marginTop: 10, marginLeft: p?.exists && !pointed ? 8 : 0 }} disabled={busy || !pointed}
                  onClick={async () => {
                    setBusy(true); setMsg('');
                    try { const r = await api<any>('/api/admin/keeper/run', { admin: wallet }); setMsg(r.error ? `Keeper: ${r.error}` : r.skipped === 'nothing to pass on' ? 'Checked: no fees to claim yet. The keeper will pick them up once coins trade.' : r.skipped ? `Keeper: ${r.skipped}` : `Fed ${usd(r.fed ?? 0, 2)} to the Qubit, forwarded ${usd(r.forwarded ?? 0, 2)}.`); load(); }
                    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
                  }}>Run now</button>
              </div>
            );
          })()}

          <h3>3 · Top up the Qubit yourself</h3>
          <p className="small muted">Optional. Sends USDC from this wallet straight into the bounty, on top of what the keeper feeds it.</p>
          <div className="row">
            <input className="small-input" inputMode="decimal" placeholder="USDC" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            <button className="btn primary" disabled={busy || !amount} onClick={() => run('/api/admin/feed/build', { amount }, 'feed', 'Bounty fed.')}>Feed bounty</button>
          </div>
        </>
      )}
      {msg && <p className="small msg" style={{ marginTop: 12 }}>{msg}</p>}
    </div>
  );
}
