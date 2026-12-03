// The Canary tripwire: a Solana address that nobody holds a private key for.
// Derivation (anyone can reproduce it):
//   for i = 0, 1, 2 ...: h = SHA-512("CANARY/TRIPWIRE/v1/" + i)[0..32]
//   take the first h that decodes to an Ed25519 point P, set Q = 8·P (clears the
//   small-order part). Q's bytes are the tripwire address.
// Nobody knows the discrete log of Q, so the only way to sign for it is to break
// Ed25519, which is what a large quantum computer would do.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { PublicKey } from '@solana/web3.js';

export const TRIPWIRE_SEED = 'CANARY/TRIPWIRE/v1/';

export function deriveTripwire() {
  const Point = ed25519.ExtendedPoint ?? ed25519.Point;
  for (let i = 0; i < 10000; i++) {
    const h = sha512(new TextEncoder().encode(TRIPWIRE_SEED + i)).slice(0, 32);
    let P;
    try { P = Point.fromBytes(h); } catch { continue; }
    const Q = P.clearCofactor();
    if (Q.equals(Point.ZERO)) continue;
    const bytes = Q.toRawBytes ? Q.toRawBytes() : Q.toBytes();
    return { counter: i, address: new PublicKey(bytes) };
  }
  throw new Error('no point found');
}
