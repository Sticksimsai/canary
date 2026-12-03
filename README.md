# Canary

A USDC-paired memecoin launchpad on Solana, built on **Raydium LaunchLab**, with a live **quantum tripwire** and a **keyless vault** for your bags.

- **Launches.** Raydium LaunchLab on Canary's own platform config: USDC quote, $4K → $40K market cap (≈$9.6K raised), 0.5% platform + 0.5% creator fee, no mint authority, and 100% of graduated CPMM liquidity burned. No keys left to crack or rug with.
- **Keyless vault.** Like a disposable card for memecoins. You pay USDC from your wallet; the coins land in a vault account that has no private key. The on-chain program (`programs/canary-vault`) only lets you:
  - buy on the LaunchLab curve (tokens stay in the vault),
  - sell on the curve, with every USDC sent to your **home** address in the same instruction,
  - send tokens to your home address,
  - change home with your 12 rescue words (a hash preimage, so quantum-safe), or after a 72-hour wait that the words can cancel.

  A drainer that gets you to sign something finds nothing to take, and LaunchLab can't be pointed at anyone else's token account.
- **Tripwire.** `DChDfNxKwq9yw1dN3Un7m6hp18Xwv88J9tM8iKztgoUZ` is an Ed25519 point made by hashing the public seed `CANARY/TRIPWIRE/v1/` + counter. Nobody chose a secret key for it, so it can only be signed for by breaking Ed25519. It holds a USDC bounty. Reproduce it with `node scripts/verify-tripwire.mjs`.
- **Circuit breaker.** Any transaction *signed* by the tripwire trips the alarm, and launching and trading through Canary stop.
- **Lifeboat.** Holders register `SHA-256("canary-lifeboat-v1|<wallet>|<12-word phrase>")` on-chain via a memo, to prove ownership later even if a wallet key is cracked.

## Run

```
npm ci
npm run build
RPC_URL=<helius url> ADMIN_WALLET=<platform wallet> VAULT_PROGRAM_ID=<vault program> npm start
```

Env: `RPC_URL`, `ADMIN_WALLET` (platform admin: creates the LaunchLab platform and claims fees; one platform per wallet, so not the Rizz admin), `CLUSTER` (`mainnet` default, or `devnet`), `VAULT_PROGRAM_ID` (leave unset and trades go straight to wallets), `DATA_DIR`, optional `PUBLIC_URL`.

The server never holds a key. It builds transactions; wallets sign them.

## Admin

Open `/admin` with `ADMIN_WALLET` connected and press **Create platform** once. Then claim fees and feed the bounty from the same page.

## Vault program

Address: `6PbdtGhixAeKYQk63RpD7jYDP7zavmyaMFeyGEiJrk3r` (program keypair kept out of git).

Ready-built binaries are in `programs/canary-vault/deploy/`. Deploy with the Solana CLI:

```
./scripts/deploy-vault.sh devnet  canary_vault-keypair.json   # free, use `solana airdrop`
./scripts/deploy-vault.sh mainnet canary_vault-keypair.json   # needs ~2.3 SOL of rent, plus ~2.3 SOL briefly for the upload buffer
```

Then set `VAULT_PROGRAM_ID` on Render.

Build and test it yourself (needs Rust + Solana CLI 2.3):

```
npm run vault:build-test   # vault program against a mock LaunchLab
npm run vault:test         # Rust tests (LiteSVM) + JS end-to-end test of the site's own transaction builders
npm run vault:build        # mainnet binary
```

**The vault program has not been audited.** Get it reviewed before people keep real money in it.
