import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCanary } from '../main';
import { usd, solscan } from '../api';
import { VERIFY } from './Bounty';
import { Film, HowVideo } from '../fx';
import { DeriveAnim, FeeFlow, CurveAnim, CollapseDemo } from '../docsfx';

const PROGRAM = 'LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj';
const PLATFORM = 'nNHqApGKZn8V6csTsMwBPFRu4SrWosqqgySQRufsRef';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const SECTIONS = [
  ['overview', 'Overview'],
  ['canary', 'The Qubit'],
  ['verify', 'Verify it yourself'],
  ['keeper', 'How the bounty grows'],
  ['launch', 'Launching a coin'],
  ['curve', 'Curve and graduation'],
  ['trading', 'Trading'],
  ['disposable', 'Disposable wallets'],
  ['chart', 'Reading the chart'],
  ['fees', 'Fees'],
  ['creators', 'For creators'],
  ['lifeboat', 'Entangle'],
  ['alarm', 'If the Qubit collapses'],
  ['limits', 'What it can’t do'],
  ['security', 'Security model'],
  ['addresses', 'Addresses'],
] as const;

function Addr({ v }: { v?: string | null }) {
  if (!v) return <span className="muted">…</span>;
  return <a className="mono text-link" href={solscan(v)} target="_blank" rel="noreferrer">{v}</a>;
}

export default function Docs() {
  const { state, keeper } = useCanary();
  const [keeperAddr, setKeeperAddr] = useState<string>('');
  const [on, setOn] = useState('overview');
  useEffect(() => { fetch('/api/keeper').then((r) => r.json()).then((k) => setKeeperAddr(k.address)).catch(() => {}); }, []);
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50);
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setOn(e.target.id)), { rootMargin: '-20% 0px -70% 0px' });
    document.querySelectorAll('.docs-body section').forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  const share = keeper?.share ?? 20, every = keeper?.everyMinutes ?? 15;

  return (
    <div className="docs">
      <nav className="docs-nav" aria-label="Docs sections">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className={on === id ? 'on' : ''}>{label}</a>)}
      </nav>
      <article className="docs-body">
        <section id="overview">
          <span className="eyebrow">Docs</span>
          <h1>How <em>Qpad</em> works</h1>
          <p className="lead">Qpad is a memecoin launchpad on Solana. Every coin is paired with USDC, has a fixed supply, locks its liquidity when it graduates, and is watched by a public quantum alarm called the Qubit.</p>
          <HowVideo />
          <p style={{ marginTop: 18 }}>Coins are created on Raydium LaunchLab under the Qpad platform. Our server builds each transaction and your wallet signs it; Qpad never holds your funds or keys.</p>
        </section>

        <section id="canary">
          <h2>The Qubit</h2>
          <div className="docs-banner"><Film name="qubit" /></div>
          <p>The Qubit is a wallet holding a USDC bounty that nobody holds the key to. The name is a metaphor: like a qubit, it has two states that matter. While the bounty sits untouched it is <b>coherent</b>, and nobody has broken the keys. If the bounty ever moves it has <b>collapsed</b>, and quantum has arrived.</p>
          <ol>
            <li><b>No key exists.</b> The address was made by hashing a public phrase onto the Ed25519 curve. No private key was ever generated, by us or anyone.</li>
            <li><b>Only a quantum computer could open it.</b> Working out a private key from a public address is what a large quantum computer running Shor's algorithm is expected to do.</li>
            <li><b>So it's a measurement.</b> Deposits never need the wallet's signature. If any transaction is ever <i>signed</i> by the Qubit, someone has broken an Ed25519 key, and it's public proof.</li>
            <li><b>If it collapses, Qpad pauses.</b> Launching and trading through Qpad stop so stolen coins can't be swapped into USDC here.</li>
          </ol>
          <p>Right now the bounty holds <b>{usd(state?.bountyUsdc, 2)}</b>. See it live on the <Link to="/qubit" className="text-link">Qubit page</Link>.</p>
        </section>

        <section id="verify">
          <h2>Verify it yourself</h2>
          <p>The Qubit's address comes from hashing <span className="mono">"{state?.tripwireSeed ?? 'QPAD/QUBIT/v1/'}"</span> plus a counter with SHA-512 until the result decodes as a point on the curve. This script reproduces it:</p>
          <DeriveAnim seed={state?.tripwireSeed ?? 'QPAD/QUBIT/v1/'} counter={state?.tripwireCounter ?? 1} address={state?.tripwire ?? ''} />
          <pre className="code">{VERIFY(state?.tripwireSeed ?? 'QPAD/QUBIT/v1/')}</pre>
          <p>It prints counter {state?.tripwireCounter ?? 0} and the address <span className="mono">{state?.tripwire ?? '…'}</span>. Because the point came from a hash, nobody knows a scalar that produces it.</p>
        </section>

        <section id="keeper">
          <h2>How the bounty grows</h2>
          <div className="docs-banner"><Film name="keeper" /></div>
          <FeeFlow share={share} every={every} />
          <p>A small keeper wallet is set as the Qpad platform's fee-claim wallet. Every {every} minutes it:</p>
          <ol>
            <li>claims the platform fees collected on LaunchLab, once at least $5 has built up;</li>
            <li>sends <b>{share}%</b> of them to the Qubit's bounty;</li>
            <li>forwards the rest to the Qpad treasury, in the same transaction.</li>
          </ol>
          <p>It never holds more than one claim at a time, and it stops moving money if the Qubit ever collapses. So far it has fed <b>{usd(keeper?.fedTotal ?? 0, 2)}</b> into the bounty. Anyone can also add to the bounty from the Qubit page.</p>
        </section>

        <section id="launch">
          <h2>Launching a coin</h2>
          <ul>
            <li><b>Name, ticker and image</b> are required and can't be changed after launch.</li>
            <li><b>Description</b> is optional.</li>
            <li><b>Dev buy</b> is optional: enter an amount of USDC and your first buy is made as part of the launch, so nobody gets in before you.</li>
            <li><b>X link</b> is optional and can be added or changed later by the creator, by signing a message from the creator wallet. No transaction or gas is needed.</li>
            <li><b>Website</b> is set for you: it always points to the coin's own page on Qpad, so it can't be swapped for a scam site.</li>
          </ul>
          <p>Coins launched under the Qpad platform from other LaunchLab front ends, such as Proxima, appear on Qpad automatically within a minute, as long as they're paired with USDC.</p>
        </section>

        <section id="curve">
          <h2>Curve and graduation</h2>
          <div className="docs-banner"><Film name="curve" /></div>
          <CurveAnim />
          <table className="kv"><tbody>
            <tr><td>Starting market cap</td><td>$4,000</td></tr>
            <tr><td>Graduation market cap</td><td>$40,000</td></tr>
            <tr><td>Sold on the curve</td><td>about 76% of supply</td></tr>
            <tr><td>USDC raised at graduation</td><td>about $9,600</td></tr>
            <tr><td>Supply</td><td>1,000,000,000, fixed, no mint key</td></tr>
            <tr><td>After graduation</td><td>Raydium CPMM pool; 90% of LP burned, 10% locked to the platform</td></tr>
          </tbody></table>
        </section>

        <section id="trading">
          <h2>Trading</h2>
          <p>Every trade is a swap between USDC and the coin on its LaunchLab bonding curve. You need USDC to buy and a little SOL for network fees.</p>
          <ul>
            <li><b>Price moves along the curve.</b> Each buy raises the price and each sell lowers it. There is no order book and no counterparty to wait for.</li>
            <li><b>Slippage.</b> Trades allow up to 5% movement between the quote you see and the price you get. If the price moves further, the trade fails and nothing is spent.</li>
            <li><b>You sign, we build.</b> Qpad's server builds the transaction and your wallet signs it. You can read every instruction in your wallet before approving.</li>
            <li><b>After graduation</b> the coin trades in a Raydium pool. It can be traded on Raydium, Jupiter and any app that routes through them.</li>
          </ul>
          <h3>A worked example</h3>
          <p>A new coin starts at a $4,000 market cap. Buying $100 of it costs about $1.50 in fees and returns roughly 24 million coins, about 2.4% of supply, and moves the market cap to around $4,180. The same $100 near graduation buys far fewer coins, because the price has risen about tenfold.</p>
        </section>

        <section id="disposable">
          <h2>Disposable wallets</h2>
          <p>A disposable wallet works like a disposable card. Your main wallet sends it plain USDC, and the disposable wallet does the trading and holds the coins. Choose "Disposable wallet" in the trade panel, or manage them on the <Link to="/wallets">Wallets page</Link>.</p>
          <ul>
            <li><b>What your main wallet signs.</b> One plain transfer: the USDC for the buy, plus about 0.01 SOL for network fees when the disposable wallet is low. It never signs a trade.</li>
            <li><b>Where the key lives.</b> The disposable wallet is made in your browser and kept there. Qpad's server never sees its key. It only builds unsigned transactions and reads public balances.</li>
            <li><b>Backup is required.</b> You download a backup file before the first buy. Without it, clearing your browser data or changing device loses whatever the wallet holds. The file also imports into Phantom or Solflare.</li>
            <li><b>Getting money out.</b> Sell from the disposable wallet, then withdraw USDC, coins or everything to your connected wallet. Withdrawing everything also closes its empty accounts and returns the SOL.</li>
            <li><b>What it does not do.</b> It limits what a bad coin or a fake site can reach. It does not protect the disposable wallet itself if your device is compromised, and it is not private: the funding transfer is public.</li>
          </ul>
        </section>

        <section id="chart">
          <h2>Reading the chart</h2>
          <p>Each coin page charts market cap in USDC, which is the price multiplied by the fixed one-billion supply.</p>
          <table className="kv"><tbody>
            <tr><td>Timeframes</td><td>1m, 5m, 15m, 1h and 4h. Each candle covers that much time.</td></tr>
            <tr><td>Candles</td><td>The body runs from the open to the close; the wick shows the high and low. Green closed higher than it opened, red closed lower.</td></tr>
            <tr><td>Line</td><td>The closing value of each period, for a cleaner view of the trend.</td></tr>
            <tr><td>Volume bars</td><td>USDC traded in each period, drawn under the chart from the recent trades Qpad has loaded.</td></tr>
            <tr><td>Dashed gold line</td><td>The $40,000 graduation level, shown when it is in range.</td></tr>
            <tr><td>Crosshair</td><td>Hover a candle to read its open, high, low, close and volume.</td></tr>
          </tbody></table>
          <p>Price history comes from Raydium's LaunchLab data. If that is unavailable, Qpad rebuilds the chart from the pool's on-chain transactions, which covers fewer trades.</p>
        </section>

        <section id="fees">
          <h2>Fees</h2>
          <table className="kv"><tbody>
            <tr><td>Launching</td><td>Free, plus Solana network fees</td></tr>
            <tr><td>Creator fee</td><td>0.5% of every trade on the curve, in USDC, claimable any time from the coin page</td></tr>
            <tr><td>Platform fee</td><td>0.75% of every trade on the curve; {share}% of it feeds the Qubit</td></tr>
            <tr><td>Raydium fee</td><td>0.25% of every trade</td></tr>
          </tbody></table>
        </section>

        <section id="creators">
          <h2>For creators</h2>
          <ul>
            <li><b>Earnings.</b> You earn 0.5% of every trade on your coin's curve, paid in USDC. It builds up on-chain and you claim it from your coin page with the wallet that launched the coin.</li>
            <li><b>Dev buy.</b> If you want a starting position, set it at launch. It is part of the launch itself, so it is visible on-chain from the first block.</li>
            <li><b>What you can change.</b> Only the X link. Name, ticker, image and supply are permanent.</li>
            <li><b>What you can't do.</b> You can't mint more, pull liquidity or change the website link. That is the point.</li>
          </ul>
        </section>

        <section id="lifeboat">
          <h2>Entangle</h2>
          <div className="docs-banner"><Film name="entangle" /></div>
          <p>Entangling links your wallet to a secret only you hold. Your wallet signs a memo containing a hash of a 12-word phrase you keep offline. The phrase is hashed in your browser and never leaves your device; only the hash goes on-chain, in a memo.</p>
          <p>If keys are ever broken, the dated on-chain record is your proof that the wallet was yours before anything happened. Recovery based on these proofs is planned for a later phase; today, entangling only creates the record.</p>
          <p className="callout">Never use your wallet's recovery phrase here, and never type your entanglement phrase into any other site.</p>
        </section>

        <section id="alarm">
          <h2>If the Qubit collapses</h2>
          <p>Qpad's server checks the Qubit&apos;s transaction history every 30 seconds. Deposits into the bounty are signed by the sender, never by the Qubit. If any transaction appears with the Qubit itself as a signer:</p>
          <ol>
            <li>the Qubit is marked collapsed and stays that way; the transaction is shown on the Qubit page as proof;</li>
            <li>launching and trading through Qpad stop, so nothing can be swapped into USDC here;</li>
            <li>the keeper stops claiming and moving fees;</li>
            <li>the status strip on every page turns red and points to Entangle.</li>
          </ol>
          <CollapseDemo />
          <p className="callout">The pause is enforced by Qpad's server, which builds every transaction for this site. It is not an on-chain switch, so it can't stop trades made directly against LaunchLab or Raydium from other apps.</p>
        </section>

        <section id="limits">
          <h2>What it can’t do</h2>
          <ul>
            <li>The Qubit relies on the first quantum attacker taking the bounty before, or while, attacking anything else. A bigger bounty makes that more likely, not certain.</li>
            <li>The pause covers trading through Qpad. It can't freeze coins on other apps.</li>
            <li>Your own wallet still uses ordinary Ed25519 keys. Qpad protects what a launchpad controls: supply, liquidity and the pair.</li>
          </ul>
        </section>

        <section id="security">
          <h2>Security model</h2>
          <table className="kv"><tbody>
            <tr><td>Your funds</td><td>Stay in your wallet. Qpad never takes custody; it only builds transactions for you to sign.</td></tr>
            <tr><td>Coin supply</td><td>Fixed by LaunchLab at creation. No mint authority exists afterwards.</td></tr>
            <tr><td>Liquidity</td><td>Held by the LaunchLab program on the curve, then in a Raydium pool with 90% of LP burned and 10% locked.</td></tr>
            <tr><td>The bounty</td><td>Sits in a wallet with no private key. Nobody, including Qpad, can withdraw it.</td></tr>
            <tr><td>The keeper</td><td>A server-held wallet that only ever holds one fee claim and a little SOL for gas. If it were compromised, at most one unclaimed sweep of platform fees is at risk.</td></tr>
            <tr><td>Token metadata</td><td>Hosted by Qpad for coins launched here. The website field always points to the coin's Qpad page.</td></tr>
          </tbody></table>
          <p>The code is open source on <a className="text-link" href="https://github.com/Sticksimsai/canary" target="_blank" rel="noreferrer">GitHub</a>. It has not had an independent security audit.</p>
        </section>

        <section id="addresses">
          <h2>Addresses</h2>
          <table className="kv"><tbody>
            <tr><td>The Qubit (bounty wallet)</td><td><Addr v={state?.tripwire} /></td></tr>
            <tr><td>The Qubit's USDC account</td><td><Addr v={state?.tripwireAta} /></td></tr>
            <tr><td>Keeper</td><td><Addr v={keeperAddr} /></td></tr>
            <tr><td>Qpad platform (LaunchLab)</td><td><Addr v={PLATFORM} /></td></tr>
            <tr><td>LaunchLab program</td><td><Addr v={PROGRAM} /></td></tr>
            <tr><td>USDC mint</td><td><Addr v={USDC} /></td></tr>
          </tbody></table>
        </section>
      </article>
    </div>
  );
}
