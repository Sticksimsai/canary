import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, usd, solscan } from '../api';
import { useCanary } from '../main';

export default function Admin() {
  const { state, refresh } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [percent, setPercent] = useState('25');
  const [fees, setFees] = useState<number | null>(null);
  const wallet = publicKey?.toBase58();
  const isAdmin = !!wallet && wallet === state?.adminWallet;

  useEffect(() => { if (isAdmin) api('/api/admin/fees').then((r) => setFees(r.unclaimedPartnerUsdc)).catch(() => {}); }, [isAdmin]);

  async function createConfig() {
    if (!signTransaction) return;
    setBusy(true); setMsg('');
    try {
      const b = await api('/api/admin/config/build', { admin: wallet });
      await signAndSend(b.tx, signTransaction, { kind: 'config', config: b.config });
      setMsg('Config live: ' + b.config); refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function feed() {
    if (!signTransaction) return;
    setBusy(true); setMsg('');
    try {
      const b = await api('/api/admin/feed/build', { admin: wallet, percent });
      if (!b.txs.length) { setMsg('No platform fees to feed yet.'); return; }
      for (const tx of b.txs) await signAndSend(tx, signTransaction, { kind: 'feed' });
      setMsg(`Fed ${usd(b.totalUsdc, 2)} to the tripwire.`); refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (!state) return <p className="muted">Loading…</p>;
  if (!wallet) return <div className="narrow"><h1>Admin</h1><button className="btn primary" onClick={() => setVisible(true)}>Connect admin wallet</button></div>;
  if (!state.adminWallet) return <div className="narrow"><h1>Admin</h1><p>Set <span className="mono">ADMIN_WALLET</span> on the server to your platform wallet address, then reload.</p></div>;
  if (!isAdmin) return <div className="narrow"><h1>Admin</h1><p className="muted">This wallet isn't the platform admin.</p></div>;

  return (
    <div className="narrow">
      <h1>Admin</h1>
      <h3>1 · Launch config</h3>
      {state.configKey ? (
        <p>Live: <a className="mono" href={solscan(state.configKey)} target="_blank" rel="noreferrer">{state.configKey}</a></p>
      ) : (
        <>
          <p className="small muted">Creates the Meteora config for every Qanary launch: USDC quote, $4K → $40K curve, 1% fee split 50/50, no mint authority, all LP permanently locked. Your wallet is the fee claimer. Costs a little SOL in rent.</p>
          <button className="btn primary" disabled={busy} onClick={createConfig}>{busy ? 'Confirm…' : 'Create launch config'}</button>
        </>
      )}
      <h3>2 · Feed the canary</h3>
      <p className="small muted">Claims a share of unclaimed platform fees straight into the tripwire's USDC account, on-chain. Unclaimed now: {fees === null ? '…' : usd(fees, 2)}</p>
      <div className="row">
        <input className="amount small-input" value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, ''))} /> <span>%</span>
        <button className="btn primary" disabled={busy || !state.configKey} onClick={feed}>Feed bounty</button>
      </div>
      {msg && <p className="small msg">{msg}</p>}
    </div>
  );
}
