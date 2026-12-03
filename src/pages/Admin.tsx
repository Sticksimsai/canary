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
  const [feed, setFeed] = useState('');
  const [fees, setFees] = useState<number | null>(null);
  const wallet = publicKey?.toBase58();
  const isAdmin = !!wallet && wallet === state?.adminWallet;
  const sign = signTransaction as any;

  const loadFees = () => api('/api/admin/fees').then((r) => setFees(r.unclaimedPlatformUsdc)).catch(() => {});
  useEffect(() => { if (isAdmin) loadFees(); }, [isAdmin]);

  async function run(fn: () => Promise<string>) {
    setBusy(true); setMsg('');
    try { setMsg(await fn()); refresh(); loadFees(); } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  const createPlatform = () => run(async () => {
    const b = await api('/api/admin/platform/build', { admin: wallet });
    await signAndSend(b.tx, sign, { kind: 'platform' });
    return 'Platform live: ' + b.platformId;
  });
  const claim = () => run(async () => {
    const b = await api('/api/admin/claim/build', { admin: wallet });
    await signAndSend(b.tx, sign, { kind: 'claim' });
    return 'Claimed platform fees to the admin wallet.';
  });
  const feedBounty = () => run(async () => {
    const b = await api('/api/bounty/fund/build', { owner: wallet, amount: feed });
    await signAndSend(b.tx, sign, { kind: 'fund' });
    setFeed('');
    return `Fed ${usd(Number(feed), 2)} to the tripwire.`;
  });

  if (!state) return <p className="muted">Loading…</p>;
  if (!wallet) return <div className="narrow"><h1>Admin</h1><button className="btn primary" onClick={() => setVisible(true)}>Connect admin wallet</button></div>;
  if (!state.adminWallet) return <div className="narrow"><h1>Admin</h1><p>Set <span className="mono">ADMIN_WALLET</span> on the server to your platform wallet address, then reload.</p></div>;
  if (!isAdmin) return <div className="narrow"><h1>Admin</h1><p className="muted">This wallet isn't the platform admin.</p></div>;

  return (
    <div className="narrow">
      <h1>Admin</h1>
      <p className="small muted">Network: {state.cluster} · vault program: {state.vaultProgram ? <a className="mono" href={solscan(state.vaultProgram)} target="_blank" rel="noreferrer">{state.vaultProgram}</a> : 'not set (buys go to wallets)'}</p>
      <h3>1 · Raydium LaunchLab platform</h3>
      {state.platformReady ? (
        <p>Live: <a className="mono" href={solscan(state.platformId!)} target="_blank" rel="noreferrer">{state.platformId}</a></p>
      ) : (
        <>
          <p className="small muted">Creates Canary's LaunchLab platform: USDC curves from {usd(state.curve.startMc)} to {usd(state.curve.gradMc)} market cap
            (about {usd(state.curve.raiseUsdc)} raised), 0.5% platform fee + 0.5% creator fee, and 100% of graduated liquidity burned.
            Your wallet claims the platform fees. One platform per wallet, so use a wallet that doesn't already run one (not the Rizz admin). Costs a little SOL in rent.</p>
          <button className="btn primary" disabled={busy} onClick={createPlatform}>{busy ? 'Confirm…' : 'Create platform'}</button>
        </>
      )}
      <h3>2 · Claim fees</h3>
      <p className="small muted">Unclaimed platform fees: {fees === null ? '…' : usd(fees, 2)}</p>
      <button className="btn" disabled={busy || !state.platformReady} onClick={claim}>Claim to admin wallet</button>
      <h3>3 · Feed the canary</h3>
      <p className="small muted">Sends USDC from this wallet to the tripwire bounty.</p>
      <div className="row">
        <input className="amount small-input" placeholder="USDC" value={feed} onChange={(e) => setFeed(e.target.value.replace(/[^0-9.]/g, ''))} />
        <button className="btn primary" disabled={busy || !(Number(feed) > 0)} onClick={feedBounty}>Feed bounty</button>
      </div>
      {msg && <p className="small msg">{msg}</p>}
    </div>
  );
}
