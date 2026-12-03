#!/usr/bin/env bash
# Deploy the Canary vault program with the Solana CLI.
#   ./scripts/deploy-vault.sh devnet  path/to/canary_vault-keypair.json
#   ./scripts/deploy-vault.sh mainnet path/to/canary_vault-keypair.json
# The program keypair fixes the address (6PbdtGhixAeKYQk63RpD7jYDP7zavmyaMFeyGEiJrk3r). Your default
# Solana CLI wallet pays and becomes the upgrade authority.
set -euo pipefail
NET=${1:?devnet or mainnet}; KEY=${2:?program keypair json}
case "$NET" in
  devnet)  URL=https://api.devnet.solana.com;       SO=programs/canary-vault/deploy/canary_vault_devnet.so ;;
  mainnet) URL=${RPC_URL:-https://api.mainnet-beta.solana.com}; SO=programs/canary-vault/deploy/canary_vault_mainnet.so ;;
  *) echo "devnet or mainnet"; exit 1 ;;
esac
echo "Program: $(solana-keygen pubkey "$KEY")  ->  $NET"
echo "Payer:   $(solana address)  balance: $(solana balance --url "$URL")"
solana program deploy "$SO" --program-id "$KEY" --url "$URL" --with-compute-unit-price 50000
echo "Done. Set VAULT_PROGRAM_ID=$(solana-keygen pubkey "$KEY") on Render."
