import { Buffer } from 'buffer';
(window as any).Buffer ??= Buffer;
import React, { createContext, useContext, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation } from 'react-router-dom';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import '@solana/wallet-adapter-react-ui/styles.css';
import './styles.css';
import { api, State, Coin, usd } from './api';
import { BootScreen, Spotlight, PixelCanary } from './fx';
import Home from './pages/Home';
import CoinPage from './pages/Coin';
import Launch from './pages/Launch';
import Bounty from './pages/Bounty';
import Lifeboat from './pages/Lifeboat';
import Admin from './pages/Admin';

const StateCtx = createContext<{ state: State | null; refresh: () => void }>({ state: null, refresh: () => {} });
export const useCanary = () => useContext(StateCtx);

function Ticker({ state, coins }: { state: State | null; coins: Coin[] }) {
  const items = [
    <>tripwire <b>|{state?.tripped ? 'TRIPPED' : 'ARMED'}⟩</b></>,
    <>quantum bounty <b>{usd(state?.bountyUsdc, 2)}</b></>,
    <>private key <b>none</b></>,
    <>lifeboat tickets <b>{state?.tickets ?? 0}</b></>,
    <>pair <b>USDC</b></>,
    ...coins.slice(0, 12).map((c) => <>${c.symbol} <b>{usd(c.marketCap)}</b></>),
  ];
  const run = [...items, ...items];
  return <div className="ticker"><div className="marquee">{run.map((it, i) => <span key={i}>{it}</span>)}</div></div>;
}

function Shell() {
  const [state, setState] = useState<State | null>(null);
  const [coins, setCoins] = useState<Coin[]>([]);
  const refresh = () => api<State>('/api/state').then(setState).catch(() => {});
  useEffect(() => {
    refresh();
    const loadCoins = () => api<Coin[]>('/api/coins').then(setCoins).catch(() => {});
    loadCoins();
    const t = setInterval(() => { refresh(); loadCoins(); }, 20_000);
    return () => clearInterval(t);
  }, []);
  const tripped = state?.tripped;
  return (
    <StateCtx.Provider value={{ state, refresh }}>
      <BootScreen />
      <Spotlight />
      <div className="sweep" aria-hidden />
      <div className={tripped ? 'alarm-bar tripped' : 'alarm-bar'}>
        <Link to={tripped ? '/lifeboat' : '/bounty'} className="alarm-state"><i className="led" />{tripped ? 'Alarm tripped' : 'Tripwire armed'}</Link>
        <Ticker state={state} coins={coins} />
      </div>
      <header className="nav">
        <Link to="/" className="brand"><PixelCanary size={30} /> canary</Link>
        <nav>
          <NavLink to="/" end>Coins</NavLink>
          <NavLink to="/launch">Launch</NavLink>
          <NavLink to="/bounty">Tripwire</NavLink>
          <NavLink to="/lifeboat">Lifeboat</NavLink>
        </nav>
        <WalletMultiButton />
      </header>
      <main key={useLocation().pathname}>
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
        <span className="label">USDC-paired launches on Meteora · quantum tripwire on Solana</span>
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
