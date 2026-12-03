import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, Coin, signAndSend, usd, short, solscan, tokens } from '../api';
import { useVault } from './Vault';
import { VaultDoor } from '../fx';
import { useCanary } from '../main';
import { Progress } from './Home';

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
  const [quoteOut, setQuoteOut] = useState<number | null>(null);
  const [drop, setDrop] = useState(0);
  const { vault, reload: reloadVault } = useVault();
  const vaultOn = !!state?.vaultProgram && !!vault?.exists;
  const [dest, setDest] = useState<'vault' | 'wallet'>('vault');
  const toVault = vaultOn && dest === 'vault';
  const inVault = vault?.bags?.find((b) => b.mint === mint)?.amount ?? 0;

  const load = () => api<Coin>(`/api/coins/${mint}`).then(setCoin).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, [mint]);

  useEffect(() => {
    setQuoteOut(null);
    if (!(Number(amount) > 0) || !coin || coin.migrated) return;
    const t = setTimeout(() => api<{ out: number }>('/api/quote', { mint, side, amount }).then((r) => setQuoteOut(r.out)).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [amount, side, mint, coin?.migrated]);

  async function trade() {
    if (!publicKey || !signTransaction) return setVisible(true);
    setBusy(true); setMsg('');
    try {
      const path = toVault ? `/api/vault/${side}/build` : '/api/swap/build';
      const b = await api(path, { owner: publicKey.toBase58(), mint, side, amount });
      await signAndSend(b.tx, signTransaction as any, { kind: toVault ? `vault-${side}` : 'swap', mint });
      if (side === 'buy') {
        setMsg(`Bought about ${tokens(b.expectedOut)} $${coin?.symbol}${toVault ? ', safe in your vault' : ''}`);
        if (toVault) setDrop((d) => d + 1);
      } else setMsg(`Sold for about ${usd(b.expectedOut, 2)}${toVault ? ', sent home' : ''}`);
      setAmount(''); load(); reloadVault();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  if (err) return <p className="muted">{err}. <Link to="/">Back to coins</Link></p>;
  if (!coin) return <p className="muted">Loading…</p>;
  const pct = Math.round((coin.migrated ? 1 : coin.progress || 0) * 100);

  return (
    <div className="coin-layout">
      <section>
        <div className="coin-head">
          <img src={coin.image} alt="" />
          <div>
            <h1>{coin.name} <span className="tk">${coin.symbol}</span></h1>
            <div className="small muted">
              <a className="mono" href={solscan(coin.mint, 'token')} target="_blank" rel="noreferrer">{short(coin.mint, 6)}</a>
              {' · '}<button className="link" onClick={() => navigator.clipboard.writeText(coin.mint)}>copy address</button>
              {' · '}created by <a className="mono" href={solscan(coin.creator)} target="_blank" rel="noreferrer">{short(coin.creator)}</a>
              {coin.twitter && <> · <a href={coin.twitter} target="_blank" rel="noreferrer">X</a></>}
            </div>
          </div>
        </div>
        {coin.description && <p>{coin.description}</p>}
        <div className="stats">
          <div className="stat sticker"><span>Market cap</span><b>{usd(coin.marketCap)}</b></div>
          <div className="stat sticker"><span>Price</span><b>${(coin.price || 0).toPrecision(3)}</b></div>
          <div className="stat sticker"><span>USDC in pool</span><b>{usd(coin.raised)}</b></div>
          <div className="stat sticker"><span>Graduates at</span><b>{usd(coin.target)} raised</b></div>
        </div>
        <div className="curve sticker">
          <div className="row between small" style={{ marginBottom: 8 }}>
            <b>{coin.migrated ? 'Graduated to Raydium 🎓' : `${pct}% of the way to graduation`}</b>
            <span className="muted">{coin.migrated ? 'liquidity locked forever' : 'graduates at $40K market cap'}</span>
          </div>
          <Progress value={pct / 100} big />
        </div>
        <div className="chart sticker">
          <iframe title="chart" src={`https://dexscreener.com/solana/${coin.mint}?embed=1&theme=light&info=0&trades=0`} />
        </div>
        <div className="safety sticker">
          <h3>Safety checks, all built in</h3>
          <ul className="checks">
            <li>No mint key: nobody can create more ${coin.symbol}</li>
            <li>Name and image can't be changed</li>
            <li>Trades against USDC, not SOL</li>
            <li>Graduated liquidity is burned: no LP key exists</li>
            <li>Buy into a <Link to="/vault">keyless vault</Link> so drainers have nothing to take</li>
            <li>Watched by <Link to="/canary">the canary</Link></li>
          </ul>
        </div>
      </section>

      <aside className="trade sticker">
        {state?.tripped ? (
          <div className="tripped-box">The alarm has gone off, so trading is paused. <Link to="/lifeboat">Go to the lifeboat →</Link></div>
        ) : coin.migrated ? (
          <div>
            <p>This coin graduated and now trades in a Raydium pool.</p>
            <a className="btn primary full" href={`https://raydium.io/swap/?inputMint=${state?.usdcMint}&outputMint=${coin.mint}`} target="_blank" rel="noreferrer">Trade on Raydium →</a>
            {inVault > 0 && <p className="small" style={{ marginTop: 10 }}>You have {tokens(inVault)} in your vault. <Link to="/vault">Send them home</Link> to trade.</p>}
          </div>
        ) : (
          <>
            <div className="tabs">
              <button className={side === 'buy' ? 'on buy' : ''} onClick={() => setSide('buy')}>Buy</button>
              <button className={side === 'sell' ? 'on sell' : ''} onClick={() => setSide('sell')}>Sell</button>
            </div>
            {vaultOn ? (
              <>
                <div className="vault-mini"><VaultDoor size={96} spin={busy} open={drop > 0} drop={drop} /></div>
                <div className="dest">
                  <button className={dest === 'vault' ? 'on' : ''} onClick={() => setDest('vault')}>🔐 {side === 'buy' ? 'Into my vault' : `From vault (${tokens(inVault)})`}</button>
                  <button className={dest === 'wallet' ? 'on' : ''} onClick={() => setDest('wallet')}>👛 {side === 'buy' ? 'To my wallet' : 'From wallet'}</button>
                </div>
              </>
            ) : state?.vaultProgram && publicKey ? (
              <p className="small vault-nudge"><Link to="/vault">Open a keyless vault</Link> first, so drainers have nothing to take. It takes a minute.</p>
            ) : null}
            <label className="small" style={{ fontWeight: 600 }}>{side === 'buy' ? 'You pay (USDC)' : `You sell ($${coin.symbol})`}</label>
            <input className="amount" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
            {side === 'buy' && <div className="row presets">{['5', '25', '100', '500'].map((p) => <button key={p} onClick={() => setAmount(p)}>${p}</button>)}</div>}
            {side === 'sell' && toVault && inVault > 0 && <div className="row presets">{[25, 50, 100].map((p) => <button key={p} onClick={() => setAmount(String(Math.floor(inVault * p / 100 * 1e6) / 1e6))}>{p}%</button>)}</div>}
            {quoteOut !== null && <p className="small muted" style={{ margin: '0 0 10px' }}>You get about <b>{side === 'buy' ? `${tokens(quoteOut)} $${coin.symbol}` : usd(quoteOut, 2)}</b>{toVault ? (side === 'buy' ? ' → vault' : ' → home') : ''}</p>}
            <button className={`btn full ${side === 'buy' ? 'primary' : 'danger'}`} disabled={busy || !amount} onClick={trade}>
              {busy ? 'Confirm in your wallet…' : !publicKey ? 'Connect wallet' : side === 'buy' ? `Buy $${coin.symbol}${toVault ? ' into vault' : ''}` : `Sell $${coin.symbol}`}
            </button>
            {msg && <p className={msg.startsWith('Bought') || msg.startsWith('Sold') ? 'small ok-text' : 'small msg'} style={{ marginTop: 10 }}>{msg}</p>}
            <p className="small muted" style={{ marginTop: 12 }}>1% fee per trade: half to the creator, half to Canary (part of which grows the bounty). Raydium adds its own small fee.</p>
            <p className="small"><Link to="/lifeboat">Saved your lifeboat phrase yet?</Link></p>
          </>
        )}
      </aside>
    </div>
  );
}
