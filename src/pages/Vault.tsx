import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicKey } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { api, signAndSend, sendIxs, usd, short, solscan, tokens, Bag, VaultInfo } from '../api';
import { useCanary } from '../main';
import { newPhrase, isValidPhrase } from '../lifeboat';
import { VaultDoor, RouteMap, Reveal, Cipher } from '../fx';
import {
  vaultAddress, phraseHash, openVaultIx, withdrawHomeIx, changeHomeWithPhraseIx, requestHomeChangeIx,
  finishHomeChangeIx, cancelHomeChangeIx, normalisePhrase,
} from '../../shared/vault.js';

export function useVault() {
  const { state } = useCanary();
  const { publicKey } = useWallet();
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const wallet = publicKey?.toBase58();
  const load = () => {
    if (!wallet || !state?.vaultProgram) return setVault(null);
    api<VaultInfo>(`/api/vault/${wallet}`).then(setVault).catch(() => setVault(null));
  };
  useEffect(() => { load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [wallet, state?.vaultProgram]);
  return { vault, reload: load };
}

const isAddress = (s: string) => { try { new PublicKey(s); return s.length >= 32; } catch { return false; } };

function Intro({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <section className="vault-hero">
        <div>
          <span className="eyebrow"><Cipher text="like a disposable card, for memecoins" ms={1300} /></span>
          <h1>Your bags live in a vault <span className="highlight">nobody has a key to.</span></h1>
          <p className="lede">Pay in USDC from your wallet. The coins go into your vault, not your wallet. If you ever sign something
            dodgy, there's nothing there for a drainer to take, and when you sell, the dollars can only go home to you.</p>
          {children}
        </div>
        <VaultDoor size={280} />
      </section>
      <div className="steps-row">
        {[
          ['Pick home', 'The one address your money is ever allowed to go to.'],
          ['Save 12 words', 'Your rescue words. Only needed if you ever change home.'],
          ['Buy into it', 'Every buy lands in the vault. Sell or send home any time.'],
        ].map(([t, d], i) => (
          <Reveal key={t} delay={i * 90}><div className="sticker"><span className="n">{i + 1}</span><b>{t}</b><p>{d}</p></div></Reveal>
        ))}
      </div>
      <div className="sticker panel" style={{ padding: 14 }}><RouteMap /></div>
    </>
  );
}

function Setup({ onDone }: { onDone: () => void }) {
  const { state } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const wallet = publicKey!.toBase58();
  const [step, setStep] = useState(0);
  const [homeMode, setHomeMode] = useState<'self' | 'other'>('self');
  const [otherHome, setOtherHome] = useState('');
  const [words] = useState(() => newPhrase());
  const [shown, setShown] = useState(false);
  const [wrote, setWrote] = useState(false);
  const askIdx = useMemo(() => 2 + Math.floor(Math.random() * 9), []);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const home = homeMode === 'self' ? wallet : otherHome.trim();
  const homeOk = homeMode === 'self' || isAddress(home);
  const answerOk = normalisePhrase(answer) === words.split(' ')[askIdx];

  async function open() {
    if (!signTransaction || !state?.vaultProgram) return;
    setBusy(true); setMsg('');
    try {
      const pid = state.vaultProgram;
      const vault = vaultAddress(pid, wallet);
      await sendIxs([openVaultIx(pid, wallet, home, phraseHash(vault, words))], publicKey!, signTransaction as any, { kind: 'vault-open' });
      setStep(3);
      setTimeout(onDone, 1600);
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="wizard sticker">
      <div className="wizard-top">{[0, 1, 2].map((i) => <span key={i} className={i <= step ? 'on' : ''} />)}</div>
      {step === 0 && (
        <>
          <h2>Where should money go home to?</h2>
          <p className="muted">When you sell, the USDC goes here. Coins you take out of the vault go here too. Nowhere else, ever.</p>
          <div className="choice">
            <button className={homeMode === 'self' ? 'on' : ''} onClick={() => setHomeMode('self')}>
              <b>This wallet</b>Simplest. Protects you from drainers and dodgy signatures.
            </button>
            <button className={homeMode === 'other' ? 'on' : ''} onClick={() => setHomeMode('other')}>
              <b>A different wallet <span className="tag-safe">SAFEST</span></b>A cold wallet you rarely use. Even if this wallet's key leaks, the money still goes there.
            </button>
          </div>
          {homeMode === 'other' && (
            <label className="small" style={{ fontWeight: 600 }}>Home wallet address
              <input className="mono" placeholder="Solana address" value={otherHome} onChange={(e) => setOtherHome(e.target.value)} />
            </label>
          )}
          <div className="row" style={{ marginTop: 16 }}><button className="btn primary" disabled={!homeOk} onClick={() => setStep(1)}>Next →</button></div>
        </>
      )}
      {step === 1 && (
        <>
          <h2>Save your 12 rescue words</h2>
          <p className="muted">Write them on paper. You only need them to change your home address. They never leave this page: only a scrambled fingerprint goes on-chain.</p>
          <div className={shown ? 'words' : 'words blur'} onClick={() => setShown(true)}>{words.split(' ').map((w, i) => <span key={i}>{w}</span>)}</div>
          {!shown && <button className="btn" onClick={() => setShown(true)}>Tap to show words</button>}
          {shown && (
            <>
              <label className="check-line"><input type="checkbox" checked={wrote} onChange={(e) => setWrote(e.target.checked)} /> I wrote them down somewhere safe</label>
              {wrote && (
                <label className="small" style={{ fontWeight: 600 }}>Quick check: what's word #{askIdx + 1}?
                  <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={`word ${askIdx + 1}`} autoComplete="off" />
                </label>
              )}
            </>
          )}
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn" onClick={() => setStep(0)}>← Back</button>
            <button className="btn primary" disabled={!wrote || !answerOk} onClick={() => setStep(2)}>Next →</button>
          </div>
        </>
      )}
      {step >= 2 && (
        <div className="row" style={{ alignItems: 'center', gap: 26 }}>
          <VaultDoor size={170} spin={busy} open={step === 3} />
          <div style={{ flex: 1, minWidth: 240 }}>
            {step === 2 ? (
              <>
                <h2>Ready to open your vault</h2>
                <p className="muted">Home: <b className="mono">{short(home, 6)}</b>{home === wallet && ' (this wallet)'}. Costs about 0.002 SOL of rent, once.</p>
                <div className="row">
                  <button className="btn" onClick={() => setStep(1)} disabled={busy}>← Back</button>
                  <button className="btn primary" onClick={open} disabled={busy}>{busy ? 'Confirm in your wallet…' : 'Open my vault'}</button>
                </div>
                {msg && <p className="small msg">{msg}</p>}
              </>
            ) : (
              <><h2>Your vault is open 🎉</h2><p className="muted">Pick a coin and buy. It lands straight in here.</p></>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function BagSheet({ bag, mode, vault, onClose, onDone }: { bag: Bag; mode: 'sell' | 'home'; vault: VaultInfo; onClose: () => void; onDone: (m: string) => void }) {
  const { state } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const n = Number(amount);
  async function go() {
    if (!publicKey || !signTransaction) return;
    setBusy(true); setMsg('');
    try {
      if (mode === 'sell') {
        const b = await api('/api/vault/sell/build', { owner: publicKey.toBase58(), mint: bag.mint, amount });
        await signAndSend(b.tx, signTransaction as any, { kind: 'vault-sell', mint: bag.mint });
        onDone(`Sold for about ${usd(b.expectedOut, 2)}. The USDC is on its way home.`);
      } else {
        const home = new PublicKey(vault.home!);
        const mint = new PublicKey(bag.mint);
        await sendIxs([
          createAssociatedTokenAccountIdempotentInstruction(publicKey, getAssociatedTokenAddressSync(mint, home, true), home, mint),
          withdrawHomeIx(state!.vaultProgram!, { owner: publicKey, mint, home, amount: BigInt(Math.floor(n * 1e6)) }),
        ], publicKey, signTransaction as any, { kind: 'vault-withdraw' });
        onDone(`Sent ${tokens(n)} $${bag.symbol || ''} home.`);
      }
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sticker" onClick={(e) => e.stopPropagation()}>
        <h2>{mode === 'sell' ? `Sell $${bag.symbol}` : `Send $${bag.symbol} home`}</h2>
        <p className="muted small">{mode === 'sell' ? 'Sells inside the vault. The USDC goes straight to' : 'Moves the coins out of the vault to'} <b className="mono">{short(vault.home!, 5)}</b>.</p>
        <input className="amount" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
        <div className="row presets">{[25, 50, 100].map((p) => <button key={p} onClick={() => setAmount(String(Math.floor(bag.amount * p / 100 * 1e6) / 1e6))}>{p}%</button>)}</div>
        <button className={`btn full ${mode === 'sell' ? 'danger' : 'primary'}`} disabled={busy || !(n > 0) || n > bag.amount} onClick={go}>
          {busy ? 'Confirm in your wallet…' : mode === 'sell' ? 'Sell to USDC' : 'Send home'}
        </button>
        {msg && <p className="small msg" style={{ marginTop: 10 }}>{msg}</p>}
      </div>
    </div>
  );
}

function HomePanel({ vault, reload }: { vault: VaultInfo; reload: () => void }) {
  const { state } = useCanary();
  const { publicKey, signTransaction } = useWallet();
  const [open, setOpen] = useState(false);
  const [newHome, setNewHome] = useState('');
  const [phrase, setPhrase] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const pid = state!.vaultProgram!;
  const wallet = publicKey!.toBase58();
  const vaultAddr = vault.address;
  const ready = vault.readyAt ? Date.now() >= vault.readyAt : false;

  async function run(kind: 'phrase' | 'request' | 'finish' | 'cancel') {
    if (!signTransaction) return;
    setBusy(true); setMsg('');
    try {
      const next = newPhrase();
      const ix = kind === 'phrase' ? changeHomeWithPhraseIx(pid, wallet, phrase, newHome.trim(), phraseHash(vaultAddr, next))
        : kind === 'cancel' ? cancelHomeChangeIx(pid, wallet, phrase, phraseHash(vaultAddr, next))
        : kind === 'request' ? requestHomeChangeIx(pid, wallet, newHome.trim()) : finishHomeChangeIx(pid, wallet);
      await sendIxs([ix], publicKey!, signTransaction as any, { kind: 'vault-home' });
      if (kind === 'phrase' || kind === 'cancel') setFresh(next);
      setMsg(kind === 'request' ? `Requested. It can be finished in ${state?.homeChangeDelayHours} hours.` : 'Done.');
      setPhrase(''); reload();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  const phraseOk = isValidPhrase(phrase);
  const homeOk = isAddress(newHome.trim());

  return (
    <div className="sticker panel">
      <div className="row between"><h3>Home address</h3>{!open && <button className="btn" onClick={() => setOpen(true)}>Change home</button>}</div>
      {vault.pendingHome && (
        <div className="tripped-box" style={{ marginBottom: 12 }}>
          A home change to <b className="mono">{short(vault.pendingHome, 5)}</b> is waiting.
          {ready ? ' It can be finished now.' : ` It unlocks ${new Date(vault.readyAt!).toLocaleString()}.`} Didn't ask for this? Cancel it with your rescue words below.
          <div className="row" style={{ marginTop: 10 }}>
            {ready && <button className="btn primary" disabled={busy} onClick={() => run('finish')}>Finish change</button>}
          </div>
        </div>
      )}
      {open || vault.pendingHome ? (
        <>
          <label className="small" style={{ fontWeight: 600 }}>Rescue words (12 words)
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="word word word …" autoComplete="off" />
          </label>
          {!vault.pendingHome && (
            <label className="small" style={{ fontWeight: 600, display: 'block', marginTop: 10 }}>New home address
              <input className="mono" value={newHome} onChange={(e) => setNewHome(e.target.value)} placeholder="Solana address" />
            </label>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            {vault.pendingHome
              ? <button className="btn danger" disabled={busy || !phraseOk} onClick={() => run('cancel')}>Cancel the change</button>
              : <>
                  <button className="btn primary" disabled={busy || !phraseOk || !homeOk} onClick={() => run('phrase')}>Change now</button>
                  <button className="btn" disabled={busy || !homeOk} onClick={() => run('request')} title="Lost your words? This takes 72 hours.">Lost my words: wait {state?.homeChangeDelayHours}h</button>
                </>}
          </div>
        </>
      ) : <p className="small muted" style={{ margin: 0 }}>Changing home needs your 12 rescue words, or a {state?.homeChangeDelayHours}-hour wait that your words can cancel. So a stolen wallet key alone can't redirect your money.</p>}
      {fresh && (
        <div style={{ marginTop: 14 }}>
          <b>Your old words are now public. Here are your new rescue words. Write them down:</b>
          <div className="words">{fresh.split(' ').map((w, i) => <span key={i}>{w}</span>)}</div>
        </div>
      )}
      {msg && <p className="small msg" style={{ color: msg === 'Done.' || msg.startsWith('Requested') ? 'var(--green)' : undefined }}>{msg}</p>}
    </div>
  );
}

export default function VaultPage() {
  const { state } = useCanary();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const { vault, reload } = useVault();
  const [sheet, setSheet] = useState<{ bag: Bag; mode: 'sell' | 'home' } | null>(null);
  const [toast, setToast] = useState('');

  if (!state) return <p className="muted">Loading…</p>;
  if (!state.vaultProgram) return <Intro><p className="hand-note">The vault is opening very soon. Until then, buys go to your wallet as normal.</p></Intro>;
  if (!publicKey) return <Intro><button className="btn primary" onClick={() => setVisible(true)}>Connect wallet to open your vault</button></Intro>;
  if (!vault) return <p className="muted">Checking your vault…</p>;
  if (!vault.exists) return <div className="narrow wide"><div className="page-title"><div><h1>Open your vault</h1><p>Three quick steps. About a minute.</p></div></div><Setup onDone={reload} /></div>;

  const bags = vault.bags || [];
  const total = bags.reduce((s, b) => s + (b.valueUsdc || 0), 0);
  return (
    <div className="vault-dash">
      <aside className="sticker vault-side">
        <VaultDoor size={200} open={bags.length > 0} />
        <div className="muted">Bags in your vault</div>
        <div className="total">{usd(total, 2)}</div>
        <span className="vault-badge">🔑 no private key</span>
        <div className="home-pill">🏠 home <b>{short(vault.home!, 4)}</b>{vault.home === publicKey.toBase58() && <span className="muted">(this wallet)</span>}</div>
        <p className="small muted" style={{ marginTop: 12 }}>Vault <a className="mono" href={solscan(vault.address)} target="_blank" rel="noreferrer">{short(vault.address, 4)}</a></p>
      </aside>
      <section>
        <div className="section-head" style={{ marginTop: 0 }}><div><h2>Your bags</h2><p>Each one is locked in the vault. Sell to USDC, or send it home.</p></div></div>
        {toast && <p className="ok-text">{toast}</p>}
        {!bags.length ? (
          <div className="empty sticker"><VaultDoor size={110} /><p>Empty for now. Buy any coin and it lands here.</p><Link to="/" className="btn primary">Browse coins</Link></div>
        ) : (
          <div className="bag-list">
            {bags.map((b, i) => (
              <div className="bag" key={b.mint} style={{ animationDelay: `${i * 60}ms` }}>
                <span className="stamp">KEYLESS</span>
                <div className="bag-top">
                  {b.image ? <img src={b.image} alt="" /> : <img alt="" />}
                  <div><b>{b.name || short(b.mint)}</b><span>${b.symbol || '?'}</span><span>{tokens(b.amount)} tokens</span></div>
                </div>
                <div className="bag-val"><span className="muted small">worth</span><b>{b.valueUsdc === null ? '—' : usd(b.valueUsdc, 2)}</b></div>
                <div className="perf" />
                <div className="bag-actions">
                  {!b.migrated && <button className="btn danger" onClick={() => setSheet({ bag: b, mode: 'sell' })}>Sell</button>}
                  <button className="btn" onClick={() => setSheet({ bag: b, mode: 'home' })}>Send home</button>
                </div>
                {b.migrated && <p className="small muted" style={{ margin: '10px 0 0' }}>Graduated: send home to trade it on Raydium.</p>}
              </div>
            ))}
          </div>
        )}
        <HomePanel vault={vault} reload={reload} />
        <div className="sticker panel" style={{ padding: 14 }}><RouteMap homeLabel="home" /></div>
      </section>
      {sheet && <BagSheet {...sheet} vault={vault} onClose={() => setSheet(null)} onDone={(m) => { setSheet(null); setToast(m); reload(); }} />}
    </div>
  );
}
