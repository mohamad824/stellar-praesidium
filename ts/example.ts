// TypeScript consumer example for the Stellar Praesidium core API.
// Type-check only: `npm run typecheck`. Protect / Recover / Verify only.
import {
  aggregateRisk, validateDestination, DuplicateGuard, MemoryGuardStore,
  validateApiKey, type Payout, type RiskVerdict,
} from 'stellar-praesidium';

const verdict: RiskVerdict = aggregateRisk(['info', 'risky']);
const dest = validateDestination(
  'GDJEHHB2ZSHBCEDPSMW6ESQXO4W7ECT2A7VRHKHIPEYW6NXMTVSA37XJ');
if (!dest.ok) throw new Error(dest.errors.join('; '));

const payout: Payout = {
  sender: 'GDJEHHB2ZSHBCEDPSMW6ESQXO4W7ECT2A7VRHKHIPEYW6NXMTVSA37XJ',
  destination: 'GAVTVU3IPSDNLUYVG6BKZR7QAV5F4WQUXXRFFPL2LK3OFMNSFFK6BQGP',
  asset: 'XLM', amount: '5.0000000', memo: 'pay-1',
  idempotencyKey: 'order-1',
};
const guard = new DuplicateGuard(new MemoryGuardStore());
const reserved: boolean = guard.reserve(payout, 'operator').reserved;
const key: string | null = validateApiKey('example-key');
console.log(verdict, reserved, key !== null);

// Negative checks: the declarations must reject these.
// @ts-expect-error amount must be a string, not a number
const badPayout: Payout = { destination: 'G', asset: 'XLM', amount: 5 };
// @ts-expect-error verdict is a closed union
const badVerdict: RiskVerdict = 'MAYBE';
console.log(badPayout, badVerdict);
