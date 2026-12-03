import { Buffer } from 'buffer';
(window as any).Buffer ??= Buffer;
import React, { createContext, useContext, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/jetbrains-mono/800.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/major-mono-display/400.css';
import './styles.css';
import { api, State, usd } from './api';
import { InkDefs, Mark, Backdrop } from './fx';
import { BRAND } from './brand';
import Home from './pages/Home';
import CoinPage from './pages/Coin';
import Launch from './pages/Launch';
import Bounty from './pages/Bounty';
import Lifeboat from './pages/Lifeboat';
import Admin from './pages/Admin';
import VaultPage from './pages/Vault';

const StateCtx = createContext<{ state: State | null; refresh: () => void }>({ state: null, refresh: () => {} });
export const useCanary = () => useContext(StateCtx);

function Shell() {
  const [state, setState] = useState<State | null>(null);
  const refresh = () => api<State>('/api/state').then((s) => { (window as any).__cluster = s.cluster; setState(s); }).catch(() => {});
  useEffect(() => { refresh(); const t = setInterval(refresh, 20_000); return () => clearInterval(t); }, []);
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const tripped = state?.tripped;
  return (
    <StateCtx.Provider value={{ state, refresh }}>
      <InkDefs />
      <Backdrop />
      <div className={tripped ? 'status-strip tripped' : 'status-strip'}>
        <span className="dot" />
        {tripped
          ? <>The alarm has gone off. Trading is paused. <Link to="/lifeboat">Open the lifeboat →</Link></>
          : <><span className="long">The canary is singing: no quantum attack detected. Bounty</span><span className="short">All clear · bounty</span> <b>{usd(state?.bountyUsdc, 2)}</b> · <Link to="/canary">what's this?</Link></>}
      </div>
      <header className="nav">
        <Link to="/" className="brand"><Mark /> {BRAND.name.toLowerCase()}</Link>
        <nav>
          <NavLink to="/" end>Coins</NavLink>
          <NavLink to="/vault">Vault</NavLink>
          <NavLink to="/launch">Launch</NavLink>
          <NavLink to="/canary">The canary</NavLink>
          <NavLink to="/lifeboat">Lifeboat</NavLink>
        </nav>
        <WalletMultiButton />
      </header>
      <main key={pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/coin/:mint" element={<CoinPage />} />
          <Route path="/vault" element={<VaultPage />} />
          <Route path="/launch" element={<Launch />} />
          <Route path="/canary" element={<Bounty />} />
          <Route path="/bounty" element={<Bounty />} />
          <Route path="/lifeboat" element={<Lifeboat />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<p className="muted">Nothing here. <Link to="/">Back home</Link></p>} />
        </Routes>
      </main>
      <footer>
        <span>{BRAND.name} · keyless memecoins paired with USDC · watched by a quantum alarm · solana</span>
        <span className="muted">Not financial advice. Memecoins can go to zero.</span>
      </footer>
    </StateCtx.Provider>
  );
}

const wallets: never[] = []; // Phantom, Solflare, Backpack etc. register themselves via Wallet Standard
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConnectionProvider endpoint={import.meta.env.VITE_RPC || 'https://api.mainnet-beta.solana.com'}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <BrowserRouter><Shell /></BrowserRouter>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>,
);
