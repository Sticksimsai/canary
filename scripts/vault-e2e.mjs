// End-to-end check of the site's vault transaction builders (shared/vault.js) plus Raydium's SDK
// instruction layout, run against the compiled vault program and a mock LaunchLab in LiteSVM.
// Setup once:  (cd programs/vault-tests/js && npm i)   then build the .so files (see README).
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { Keypair, PublicKey, Transaction, SystemProgram, LAMPORTS_PER_SOL } from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, MINT_SIZE, ACCOUNT_SIZE, createInitializeMint2Instruction, createInitializeAccount3Instruction,
  createMintToInstruction, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, AccountLayout,
} from '@solana/spl-token';
import { buyExactInInstruction, sellExactInInstruction } from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';
import {
  vaultAddress, traderAddress, vaultAta, phraseHash, TRADER_FLOAT_LAMPORTS, openVaultIx, tradeIx, withdrawHomeIx, decodeVault,
  changeHomeWithPhraseIx, requestHomeChangeIx, finishHomeChangeIx,
} from '../shared/vault.js';

const require = createRequire(new URL('../programs/vault-tests/js/package.json', import.meta.url));
const { LiteSVM } = require('litesvm');

const VAULT = new PublicKey('6PbdtGhixAeKYQk63RpD7jYDP7zavmyaMFeyGEiJrk3r');
const MOCK_LL = new PublicKey('HZvn3J1r8F3gABC6yJT7xQEkDPBR31y6TQxVugqYpjEJ');
const svm = new LiteSVM();
svm.addProgramFromFile(VAULT, new URL('../target/deploy/canary_vault_mock.so', import.meta.url).pathname);
svm.addProgramFromFile(MOCK_LL, new URL('../target/deploy/mock_launchlab.so', import.meta.url).pathname);

const owner = Keypair.generate(), home = Keypair.generate(), thief = Keypair.generate();
svm.airdrop(owner.publicKey, BigInt(100 * LAMPORTS_PER_SOL));

function send(ixs, signers = [owner]) {
  svm.expireBlockhash();
  const tx = new Transaction().add(...ixs);
  tx.recentBlockhash = svm.latestBlockhash();
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const r = svm.sendTransaction(tx);
  if (r.constructor.name === 'FailedTransactionMetadata') return { ok: false, logs: r.meta().logs().join('\n') };
  return { ok: true };
}
const ok = (ixs, s) => { const r = send(ixs, s); assert.ok(r.ok, r.logs); };
const fails = (ixs, needle, s) => { const r = send(ixs, s); assert.ok(!r.ok, 'expected failure'); if (needle) assert.match(r.logs, new RegExp(needle)); };
const bal = (acc) => { const a = svm.getAccount(acc); return a ? AccountLayout.decode(a.data).amount : 0n; };

function mint() {
  const k = Keypair.generate();
  ok([
    SystemProgram.createAccount({ fromPubkey: owner.publicKey, newAccountPubkey: k.publicKey, space: MINT_SIZE, lamports: Number(svm.minimumBalanceForRentExemption(BigInt(MINT_SIZE))), programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(k.publicKey, 6, owner.publicKey, null),
  ], [owner, k]);
  return k.publicKey;
}
function tokenAccount(m, authority) {
  const k = Keypair.generate();
  ok([
    SystemProgram.createAccount({ fromPubkey: owner.publicKey, newAccountPubkey: k.publicKey, space: ACCOUNT_SIZE, lamports: Number(svm.minimumBalanceForRentExemption(BigInt(ACCOUNT_SIZE))), programId: TOKEN_PROGRAM_ID }),
    createInitializeAccount3Instruction(k.publicKey, m, authority),
  ], [owner, k]);
  return k.publicKey;
}
const ata = (m, o) => { ok([createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, getAssociatedTokenAddressSync(m, o, true), o, m)]); return getAssociatedTokenAddressSync(m, o, true); };

const USDC = mint(), COIN = mint();
const llAuth = PublicKey.findProgramAddressSync([Buffer.from('vault_auth_seed')], MOCK_LL)[0];
const poolBase = tokenAccount(COIN, llAuth), poolQuote = tokenAccount(USDC, llAuth);
const ownerQuote = ata(USDC, owner.publicKey);
ok([
  createMintToInstruction(USDC, ownerQuote, owner.publicKey, 1_000_000_000n),
  createMintToInstruction(COIN, poolBase, owner.publicKey, 10n ** 15n),
  createMintToInstruction(USDC, poolQuote, owner.publicKey, 500_000_000n),
]);

const vault = vaultAddress(VAULT, owner.publicKey);
const trader = traderAddress(VAULT, owner.publicKey);
const creatorFeeVault = PublicKey.findProgramAddressSync([Buffer.from('cfee')], MOCK_LL)[0];
const phrase = 'ocean  Tiger apple ';
ok([openVaultIx(VAULT, owner.publicKey, home.publicKey, phraseHash(vault, phrase))]);
let v = decodeVault(svm.getAccount(vault).data);
assert.equal(v.home, home.publicKey.toBase58());
assert.equal(v.phraseHash, phraseHash(vault, 'ocean tiger apple'), 'phrase is normalised the same way');

// Raydium SDK builds LaunchLab's instruction with the vault as trader; we wrap it.
const fakes = Array.from({ length: 5 }, () => Keypair.generate().publicKey);
const llIx = (side, amount, min) => (side === 'buy' ? buyExactInInstruction : sellExactInInstruction)(
  MOCK_LL, trader, llAuth, fakes[0], fakes[1], fakes[2], vaultAta(trader, COIN), vaultAta(trader, USDC), poolBase, poolQuote,
  COIN, USDC, TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, fakes[3], creatorFeeVault, new BN(amount), new BN(min), new BN(0));
const setupAtas = [
  createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, vaultAta(trader, USDC), trader, USDC),
  createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, vaultAta(trader, COIN), trader, COIN),
  SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: trader, lamports: TRADER_FLOAT_LAMPORTS }),
];

ok([...setupAtas, tradeIx(VAULT, { side: 'buy', owner: owner.publicKey, quoteMint: USDC, baseMint: COIN, ownerQuote, amount: 25_000_000n, minOut: 0n, launchlabIx: llIx('buy', 25_000_000, 0) })]);
assert.equal(bal(vaultAta(trader, COIN)), 25_000_000_000n, 'bag lands in the vault');
assert.equal(bal(ownerQuote), 975_000_000n);
assert.ok(svm.getAccount(creatorFeeVault), 'LaunchLab-style fee account was created with the trader paying rent');
console.log('✓ buy through the vault (SDK layout), trader pays LaunchLab rent');

const homeQuote = ata(USDC, home.publicKey);
const thiefQuote = ata(USDC, thief.publicKey);
fails([tradeIx(VAULT, { side: 'sell', owner: owner.publicKey, quoteMint: USDC, baseMint: COIN, homeQuote: thiefQuote, amount: 5_000_000_000n, minOut: 0n, launchlabIx: llIx('sell', 0, 0) })], 'NotHome');
ok([tradeIx(VAULT, { side: 'sell', owner: owner.publicKey, quoteMint: USDC, baseMint: COIN, homeQuote, amount: 5_000_000_000n, minOut: 5_000_000n, launchlabIx: llIx('sell', 0, 0) })]);
assert.equal(bal(homeQuote), 5_000_000n, 'USDC from a sale goes home');
assert.equal(bal(vaultAta(trader, USDC)), 0n);
console.log('✓ sell pays home, and only home');

fails([tradeIx(VAULT, { side: 'sell', owner: owner.publicKey, quoteMint: USDC, baseMint: COIN, homeQuote, amount: 1_000_000n, minOut: 99_000_000n, launchlabIx: llIx('sell', 0, 0) })]);
console.log('✓ slippage limit enforced');

const homeCoin = ata(COIN, home.publicKey);
ata(COIN, thief.publicKey);
ok([withdrawHomeIx(VAULT, { owner: owner.publicKey, mint: COIN, home: home.publicKey, amount: 1_000_000n })]);
assert.equal(bal(homeCoin), 1_000_000n);
console.log('✓ withdraw goes home');

const newHome = Keypair.generate().publicKey;
fails([changeHomeWithPhraseIx(VAULT, owner.publicKey, 'wrong words', newHome, phraseHash(vault, 'next phrase'))], 'WrongPhrase');
ok([changeHomeWithPhraseIx(VAULT, owner.publicKey, phrase, newHome, phraseHash(vault, 'next phrase'))]);
assert.equal(decodeVault(svm.getAccount(vault).data).home, newHome.toBase58());
console.log('✓ rescue phrase changes home');

ok([requestHomeChangeIx(VAULT, owner.publicKey, thief.publicKey)]);
fails([finishHomeChangeIx(VAULT, owner.publicKey)], 'TooEarly');
v = decodeVault(svm.getAccount(vault).data);
assert.equal(v.pendingHome, thief.publicKey.toBase58());
console.log('✓ home change without phrase waits 72h');

// A stranger can't use someone else's vault.
svm.airdrop(thief.publicKey, BigInt(LAMPORTS_PER_SOL));
const stolen = tradeIx(VAULT, { side: 'sell', owner: owner.publicKey, quoteMint: USDC, baseMint: COIN, homeQuote: thiefQuote, amount: 1n, minOut: 0n, launchlabIx: llIx('sell', 0, 0) });
stolen.keys[0] = { pubkey: thief.publicKey, isSigner: true, isWritable: false };
fails([stolen], null, [thief]);
console.log('✓ strangers are refused');
console.log('\nall vault checks passed');
