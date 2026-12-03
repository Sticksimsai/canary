import { generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

// A lifeboat ticket stores only SHA-256("canary-lifeboat-v1|<wallet>|<phrase>") on-chain.
// Hash preimages are not something quantum computers are known to meaningfully break,
// so revealing the phrase later proves you are the real owner even if your wallet key is cracked.
export const newPhrase = () => generateMnemonic(wordlist, 128);
export const normalise = (p: string) => p.trim().toLowerCase().split(/\s+/).join(' ');
export const isValidPhrase = (p: string) => validateMnemonic(normalise(p), wordlist);
export const commitmentFor = (wallet: string, phrase: string) =>
  bytesToHex(sha256(new TextEncoder().encode(`canary-lifeboat-v1|${wallet}|${normalise(phrase)}`)));
