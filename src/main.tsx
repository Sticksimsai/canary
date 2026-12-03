import { Buffer } from 'buffer';
(window as any).Buffer ??= Buffer;
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import '@solana/wallet-adapter-react-ui/styles.css';
import './styles.css';
import { api, State, Coin, usd, compact } from './api';
import { Mark } from './fx';
import { ConnectProvider, ConnectButton } from './connect';
import Home from './pages/Home';
import CoinPage from './pages/Coin';
import Launch from './pages/Launch';
import Bounty from './pages/Bounty';
import Lifeboat from './pages/Lifeboat';
import Admin from './pages/Admin';
import Docs from './pages/Docs';
import Tokens from './pages/Tokens';
import Wallets from './pages/Wallets';

export const X_URL = 'https://x.com/launchonqpad';

type Keeper = { share: number; fedTotal: number; everyMinutes: number };
const StateCtx = createContext<{ state: State | null; coins: Coin[] | null; keeper: Keeper | null; refresh: () => void }>({ state: null, coins: null, keeper: null, refresh: () => {} });
export const useCanary = () => useContext(StateCtx);

function Ticker({ coins }: { coins: Coin[] }) {
  if (!coins.length) return null;
  const items = [...coins].sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0)).slice(0, 14);
  const row = items.map((c) => (
    <Link key={c.mint} to={`/coin/${c.mint}`}><b>{c.symbol}</b><span>{compact(c.marketCap)}</span></Link>
  ));
  return (
    <div className="ticker" aria-label="Coins by market cap">
      <div className="ticker-track" style={{ animationDuration: `${Math.max(30, items.length * 7)}s` }}>{row}{row}{row}{row}</div>
    </div>
  );
}

function XIcon() {
  return <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden><path fill="currentColor" d="M18.9 2H22l-7.5 8.6L23.3 22h-6.9l-5.4-7-6.2 7H1.7l8-9.2L1.3 2h7l4.9 6.4L18.9 2zm-1.2 18h1.9L7.4 3.9h-2L17.7 20z" /></svg>;
}

function Shell() {
  const [state, setState] = useState<State | null>(null);
  const [coins, setCoins] = useState<Coin[] | null>(null);
  const [keeper, setKeeper] = useState<Keeper | null>(null);
  const refresh = () => {
    api<State>('/api/state').then(setState).catch(() => {});
    api<Coin[]>('/api/coins').then(setCoins).catch(() => setCoins((c) => c ?? []));
    api<Keeper>('/api/keeper').then(setKeeper).catch(() => {});
  };
  useEffect(() => { refresh(); const t = setInterval(refresh, 15_000); return () => clearInterval(t); }, []);
  const { pathname, hash, search } = useLocation();
  const navigate = useNavigate();
  const cleaned = useRef(false);
  // Section links scroll to their section and leave a clean address: no "#" stays in the URL.
  useEffect(() => {
    if (!hash) {
      if (cleaned.current) { cleaned.current = false; return; } // we just removed the "#": keep the scroll position
      window.scrollTo(0, 0); return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const t = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      cleaned.current = true;
      navigate(pathname + search, { replace: true });
    }, 120);
    return () => window.clearTimeout(t);
  }, [pathname, hash]);
  // Same-page links (href="#section"): scroll there without touching the address at all.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const el = document.getElementById(decodeURIComponent(a.getAttribute('href')!.slice(1)));
      if (!el) return;
      e.preventDefault();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  const tripped = state?.tripped;
  const fullBleed = pathname === '/';
  return (
    <StateCtx.Provider value={{ state, coins, keeper, refresh }}>
      <header className="nav">
        <Link to="/" className="brand" aria-label="Qpad home"><Mark /> <span>qpad</span></Link>
        <nav>
          <NavLink to="/" end>Explore</NavLink>
          <NavLink to="/tokens">Tokens</NavLink>
          <NavLink to="/qubit">The Qubit</NavLink>
          <NavLink to="/entangle">Entangle</NavLink>
          <NavLink to="/wallets">Wallets</NavLink>
          <NavLink to="/docs">Docs</NavLink>
        </nav>
        <div className="nav-right">
          <a className="nav-x" href={X_URL} target="_blank" rel="noreferrer" aria-label="Qpad on X"><XIcon /></a>
          <NavLink to="/launch" className="btn primary nav-launch"><span className="long">Launch a coin</span><span className="short">Launch</span></NavLink>
          <ConnectButton />
        </div>
      </header>
      <Ticker coins={coins || []} />
      <div className={tripped ? 'status-strip tripped' : 'status-strip'}>
        <span className="dot" />
        {tripped
          ? <>The Qubit has collapsed: its bounty moved. Trading on Qpad is paused. <Link to="/entangle">Check your entanglement</Link></>
          : <>
              <span className="lbl">The Qubit</span>
              <span className="long">coherent, no quantum break detected · bounty</span><span className="short">coherent ·</span> <b>{usd(state?.bountyUsdc, 2)}</b>
              {keeper && keeper.fedTotal > 0 && <span className="long">· {usd(keeper.fedTotal, 2)} fed from fees</span>}
              <Link to="/#how" className="push">How it works <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg></Link>
            </>}
      </div>
      <main key={pathname} className={fullBleed ? 'full' : ''}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/coin/:mint" element={<CoinPage />} />
          <Route path="/launch" element={<Launch />} />
          <Route path="/tokens" element={<Tokens />} />
          <Route path="/wallets" element={<Wallets />} />
          <Route path="/qubit" element={<Bounty />} />
          <Route path="/canary" element={<Bounty />} />
          <Route path="/bounty" element={<Bounty />} />
          <Route path="/entangle" element={<Lifeboat />} />
          <Route path="/lifeboat" element={<Lifeboat />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<div className="narrow"><h1>Nothing here.</h1><p className="muted" style={{ marginTop: 14 }}><Link to="/" className="text-link">Back to Explore</Link></p></div>} />
        </Routes>
      </main>
      <footer>
        <div className="foot">
          <div>
            <Link to="/" className="brand"><Mark /> <span>qpad</span></Link>
            <p className="muted small" style={{ maxWidth: 300 }}>The launchpad for the quantum age. Every coin is paired with USDC, has no mint key, locks its liquidity at graduation and is watched by the Qubit.</p>
          </div>
          <div><h4>Product</h4><Link to="/">Explore</Link><Link to="/tokens">Tokens</Link><Link to="/launch">Launch a coin</Link><Link to="/qubit">The Qubit</Link><Link to="/entangle">Entangle</Link><Link to="/wallets">Disposable wallets</Link></div>
          <div><h4>Learn</h4><Link to="/docs">Docs</Link><Link to="/docs#fees">Fees</Link><Link to="/docs#verify">Verify the Qubit</Link><Link to="/docs#addresses">Addresses</Link></div>
          <div><h4>Social</h4><a href={X_URL} target="_blank" rel="noreferrer">X · @launchonqpad</a></div>
        </div>
        <div className="foot-base"><span>Qpad · built on Raydium LaunchLab · Solana</span><span>Not financial advice. Memecoins can go to zero.</span></div>
      </footer>
    </StateCtx.Provider>
  );
}

const wallets: never[] = []; // Phantom, Solflare, Backpack etc. register themselves via Wallet Standard
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConnectionProvider endpoint="https://api.mainnet-beta.solana.com">
      <WalletProvider wallets={wallets} autoConnect>
        <ConnectProvider>
          <BrowserRouter><Shell /></BrowserRouter>
        </ConnectProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>,
);
