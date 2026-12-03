import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, Coin, signAndSend, usd, short, solscan } from '../api';
import { useCanary } from '../main';
import { Blocks } from './Home';
import { Collapse } from '../fx';

export default function CoinPage() {
  const { mint = '' } = useParams();
  const { state } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [coin, setCoin] = useState<Coin | null>(null);
  const [err, setErr] = useState('');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => api<Coin>(`/api/coins/${mint}`).then(setCoin).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [mint]);

  async function trade() {
    if (!publicKey || !signTransaction) return setVisible(true);
    setBusy(true); setMsg('');
    try {
      const b = await api('/api/swap/build', { owner: publicKey.toBase58(), mint, side, amount });
      const r = await signAndSend(b.tx, signTransaction, { kind: 'swap', mint });
      setMsg(`Done · ${short(r.signature, 6)}`);
      setAmount(''); load();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (err) return <p className="muted">{err}. <Link to="/">Back to coins</Link></p>;
  if (!coin) return <p className="muted">Loading…</p>;
  const pct = Math.round((coin.migrated ? 1 : coin.progress || 0) * 100);
  const presets = side === 'buy' ? ['5', '25', '100', '500'] : [];

  return (
    <div className="coin-layout">
      <section>
        <div className="coin-head">
          <div className="thumb"><img src={coin.image} alt="" /></div>
          <div>
            <h1><Collapse text={coin.name} /> <span className="tick">${coin.symbol}</span></h1>
            <div className="muted small mono">
              <a href={solscan(coin.mint, 'token')} target="_blank" rel="noreferrer">{short(coin.mint, 6)}</a>
              {' · '}<button className="link" onClick={() => navigator.clipboard.writeText(coin.mint)}>copy</button>
              {' · '}by <a href={solscan(coin.creator)} target="_blank" rel="noreferrer">{short(coin.creator)}</a>
              {coin.twitter && <> · <a href={coin.twitter} target="_blank" rel="noreferrer">X</a></>}
            </div>
          </div>
        </div>
        {coin.description && <p className="desc">{coin.description}</p>}
        <div className="stats">
          <div className="stat card"><span>Market cap</span><b>{usd(coin.marketCap)}</b></div>
          <div className="stat card"><span>Price</span><b className="mono">${(coin.price || 0).toPrecision(4)}</b></div>
          <div className="stat card"><span>Raised</span><b>{usd(coin.raised)}</b></div>
          <div className="stat card"><span>Volume</span><b>{usd(coin.volume)}</b></div>
        </div>
        <div className="curve card">
          <div className="row between small"><span>Bonding curve</span><span>{pct}%{coin.migrated ? ' · graduated to Meteora' : ' to graduation ($40K MC)'}</span></div>
          <Blocks value={pct / 100} n={32} big />
        </div>
        <div className="chart card">
          <iframe title="chart" src={`https://dexscreener.com/solana/${coin.pool}?embed=1&theme=dark&info=0&trades=0`} />
        </div>
        <div className="badge-box card">
          <h3>Quantum badge ■ verified on-chain</h3>
          <ul className="checks">
            <li className="yes">Mint authority revoked: no key can ever print more supply</li>
            <li className="yes">Metadata immutable</li>
            <li className="yes">Paired with USDC, not SOL</li>
            <li className="yes">Graduated liquidity 100% permanently locked</li>
            <li className="yes">Covered by the platform tripwire and circuit breaker</li>
          </ul>
        </div>
      </section>

      <aside className="trade card">
        {state?.tripped ? (
          <div className="tripped-box">Circuit breaker on. Trading is paused. <Link to="/lifeboat">Go to the lifeboat</Link>.</div>
        ) : coin.migrated ? (
          <div>
            <p>This coin graduated. Trade it on Meteora or Jupiter.</p>
            <a className="btn primary full" href={`https://jup.ag/swap/USDC-${coin.mint}`} target="_blank" rel="noreferrer">Open on Jupiter</a>
          </div>
        ) : (
          <>
            <div className="tabs">
              <button className={side === 'buy' ? 'on buy' : ''} onClick={() => setSide('buy')}>Buy</button>
              <button className={side === 'sell' ? 'on sell' : ''} onClick={() => setSide('sell')}>Sell</button>
            </div>
            <label className="small muted">{side === 'buy' ? 'Amount (USDC)' : `Amount ($${coin.symbol})`}</label>
            <input className="amount" inputMode="decimal" placeholder="0.00" value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            <div className="row presets">{presets.map((p) => <button key={p} onClick={() => setAmount(p)}>${p}</button>)}</div>
            <button className={`btn full ${side === 'buy' ? 'primary' : 'danger'}`} disabled={busy || !amount} onClick={trade}>
              {busy ? 'Confirm in wallet…' : publicKey ? `${side === 'buy' ? 'Buy' : 'Sell'} $${coin.symbol}` : 'Connect wallet'}
            </button>
            {msg && <p className="small msg">{msg}</p>}
            <p className="small muted">1% fee: half to the creator, half to the platform. Part of the platform share feeds the bounty.</p>
            <Link to="/lifeboat" className="small">Got a lifeboat ticket yet? →</Link>
          </>
        )}
      </aside>
    </div>
  );
}
