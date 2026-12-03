// Validates the Qanary launch config locally with Meteora's own checker.
import { canaryCurve } from '../server/curve.js';
import { validateConfigParameters } from '@meteora-ag/dynamic-bonding-curve-sdk';
import { Keypair } from '@solana/web3.js';
const c = canaryCurve();
try { validateConfigParameters({ ...c, leftoverReceiver: Keypair.generate().publicKey }); console.log('config valid'); }
catch (e) { console.log('INVALID:', e.message); process.exitCode = 1; }
console.log('curve fee bps', c.poolFees?.baseFee?.cliffFeeNumerator?.toString(), 'creator %', c.creatorTradingFeePercentage, 'migrationFeeOption', c.migrationFeeOption, 'migratedPoolFee', JSON.stringify(c.migratedPoolFee));
