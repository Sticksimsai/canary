import { Buffer } from 'buffer';
(window as any).Buffer ??= Buffer;
import React, { createContext, useContext, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Link } from 'react-router-dom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
import './styles.css';
import { api, State, usd } from './api';
import Home from './pages/Home';
import CoinPage from './pages/Coin';
import Launch from './pages/Launch';
import Bounty from './pages/Bounty';
import Lifeboat from './pages/Lifeboat';
import Admin from './pages/Admin';

const StateCtx = createContext<{ state: State | null; refresh: () => void }>({ state: null, refresh: () => {} });
export const useCanary = () => useContext(StateCtx);

function Shell() {
  const [state, setState] = useState<State | null>(null);
  const refresh = () => api<State>('/api/state').then(setState).catch(() => {});
  useEffect(() => { refresh(); const t = setInterval(refresh, 20_000); return () => clearInterval(t); }, []);
  const tripped = state?.tripped;
  return (
    <StateCtx.Provider value={{ state, refresh }}>
      <div className={tripped ? 'alarm-bar tripped' : 'alarm-bar'}>
        <span className="dot" />
        {tripped
          ? <>ALARM TRIPPED — trading paused. Open the <Link to="/lifeboat">lifeboat</Link>.</>
          : <>Tripwire armed · bounty <b>{usd(state?.bountyUsdc, 2)}</b> USDC · nobody holds its key · <Link to="/bounty">verify</Link></>}
      </div>
      <header className="nav">
        <Link to="/" className="brand"><img src="/canary.svg" alt="" width={30} height={30} /> canary</Link>
        <nav>
          <NavLink to="/" end>Coins</NavLink>
          <NavLink to="/launch">Launch</NavLink>
          <NavLink to="/bounty">Bounty</NavLink>
          <NavLink to="/lifeboat">Lifeboat</NavLink>
        </nav>
        <WalletMultiButton />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/coin/:mint" element={<CoinPage />} />
          <Route path="/launch" element={<Launch />} />
          <Route path="/bounty" element={<Bounty />} />
          <Route path="/lifeboat" element={<Lifeboat />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<p className="muted">Nothing here.</p>} />
        </Routes>
      </main>
      <footer>
        <span>USDC-paired launches on Meteora · quantum tripwire on Solana</span>
        <span className="muted">Not financial advice. Memecoins can go to zero.</span>
      </footer>
    </StateCtx.Provider>
  );
}

const wallets: never[] = []; // Phantom, Solflare, Backpack etc. register themselves via Wallet Standard
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConnectionProvider endpoint="https://api.mainnet-beta.solana.com">
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <BrowserRouter><Shell /></BrowserRouter>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  </React.StrictMode>,
);
