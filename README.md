# Qanary (qanary.fun)

A USDC-paired memecoin launchpad on Solana with a live **quantum tripwire**.

- **Tripwire.** `DChDfNxKwq9yw1dN3Un7m6hp18Xwv88J9tM8iKztgoUZ` is an Ed25519 point made by hashing the public seed `CANARY/TRIPWIRE/v1/` + counter. Nobody chose a secret key for it, so it can only be signed for by breaking Ed25519 (what a large quantum computer would do). It holds a USDC bounty fed by platform fees. Reproduce it with `node scripts/verify-tripwire.mjs`.
- **Circuit breaker.** The server watches every transaction touching the tripwire. Any transaction *signed* by it trips the alarm, and launching and trading through Canary stop.
- **Lifeboat.** Holders register `SHA-256("canary-lifeboat-v1|<wallet>|<12-word phrase>")` on-chain via a memo. After a trip, revealing the phrase proves ownership even if the wallet key was cracked.
- **Launches** run on Raydium LaunchLab: USDC quote, $4K → $40K market cap (about $9.6K raised), 0.75% platform + 0.5% creator fee (plus Raydium’s), graduates to a Raydium CPMM pool with 90% of LP burned and 10% locked as the platform fee position.

## Run

```
npm ci
npm run build
RPC_URL=<helius url> ADMIN_WALLET=<platform wallet> npm start
```

Env: `RPC_URL`, `ADMIN_WALLET` (platform wallet: fee claimer, signs config and fee feeds), `DATA_DIR` (persistent disk), optional `PUBLIC_URL`, `DBC_CONFIG`.

The server never holds a platform key. It builds transactions; wallets sign them.

## Admin

Open `/admin` with the `ADMIN_WALLET` connected. Create the launch config once, then use "Feed bounty" to send a share of platform fees straight to the tripwire.

## Phase 2

An on-chain Canary program: trustless circuit breaker that reads the tripwire on-chain, a lifeboat vault paying out against revealed phrases, and private payouts through Helius Privacy Rings.
