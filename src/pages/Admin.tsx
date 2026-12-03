import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, usd, solscan } from '../api';
import { useCanary } from '../main';

type Info = {
  platform: { id: string; exists: boolean; feeRate?: number; creatorFeeRate?: number; unclaimedUsdc?: number } | null;
  usdcConfig: { id: string; index: number; tradeFeeRate: number; minFundRaisingUsdc: number } | null;
  cpmm: { id: string; index: number; tradeFeeRate: number }[];
  fees: { platform: number; creator: number }; lp: { platformScale: number; burnScale: number }; raiseUsdc: number;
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
          <h3>1 · Qanary platform on Raydium LaunchLab</h3>
          {!info.usdcConfig && <div className="tripped-box">Raydium's USDC LaunchLab config wasn't found. Launches can't use USDC until it exists.</div>}
          {p?.exists ? (
            <div className="sticker" style={{ padding: 14 }}>
              <p style={{ margin: 0 }}>Live: <a className="mono" href={solscan(p.id)} target="_blank" rel="noreferrer">{p.id}</a></p>
              <p className="small muted" style={{ margin: '6px 0 0' }}>Platform fee {pct(p.feeRate)} · creator fee {pct(p.creatorFeeRate)} · Raydium fee {pct(info.usdcConfig?.tradeFeeRate)}</p>
            </div>
          ) : (
            <>
              <ul className="small" style={{ paddingLeft: 18 }}>
                <li>USDC curve: $4K → $40K market cap (raises about {usd(info.raiseUsdc)} USDC)</li>
                <li>Platform fee {pct(info.fees.platform)} · creator fee {pct(info.fees.creator)} · plus Raydium's {pct(info.usdcConfig?.tradeFeeRate)}</li>
                <li>At graduation: {info.lp.burnScale / 10000}% of LP burned, {info.lp.platformScale / 10000}% kept by you as a locked fee position</li>
              </ul>
              <label className="small" style={{ fontWeight: 700 }}>Graduated pool fee (Raydium CPMM)
                <select value={cp} onChange={(e) => setCp(e.target.value)} style={{ display: 'block', marginTop: 6, padding: 10, borderRadius: 8, border: '2px solid var(--ink)', width: '100%', font: 'inherit' }}>
                  {info.cpmm.map((c) => <option key={c.id} value={c.id}>{pct(c.tradeFeeRate)} (config #{c.index})</option>)}
                </select>
              </label>
              <button className="btn primary" style={{ marginTop: 12 }} disabled={busy || !cp || !info.usdcConfig}
                onClick={() => run('/api/admin/platform/build', { cpConfigId: cp }, 'platform', 'Platform created. Launches are open.')}>
                {busy ? 'Confirm in wallet…' : 'Create Qanary platform'}
              </button>
            </>
          )}

          <h3>2 · Platform fees</h3>
          <p className="small muted">Unclaimed: {usd(p?.unclaimedUsdc ?? 0, 2)} USDC. Claiming sends it to this wallet.</p>
          <button className="btn" disabled={busy || !p?.exists} onClick={() => run('/api/admin/claim/build', {}, 'claim', 'Fees claimed.')}>Claim fees</button>

          <h3>3 · Feed the canary</h3>
          <p className="small muted">Sends USDC from this wallet straight into the bounty wallet, on-chain for anyone to see.</p>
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
