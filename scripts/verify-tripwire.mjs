// Reproduces the Canary tripwire address from its public seed.
// node scripts/verify-tripwire.mjs  (needs @noble/curves @noble/hashes bs58)
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import bs58 from 'bs58';
for (let i = 0; ; i++) {
  const h = sha512(new TextEncoder().encode('CANARY/TRIPWIRE/v1/' + i)).slice(0, 32);
  let P; try { P = ed25519.Point.fromBytes(h); } catch { continue; }
  const Q = P.clearCofactor();
  if (Q.equals(ed25519.Point.ZERO)) continue;
  console.log(i, bs58.encode(Q.toBytes())); break;
}
