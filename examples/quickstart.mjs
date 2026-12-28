// Golden path — one payout obligation, protected end to end.
// Install (not on npm yet), pinned to the reviewed commit:
//   npm install git+https://github.com/mohamad824/stellar-praesidium.git#b108f3d8b16d9219db165009a9ccd09ff86ade83
// Then: node quickstart.mjs   (in a clone: npm run example)
// Offline simulation evidence; no keys, nothing signed/submitted.
// Every decision is checked: a wrong decision exits non-zero.
import { PraesidiumClient, verifyEvidencePassport } from 'stellar-praesidium';

const check = (label, actual, expected) => { console.log(label.padEnd(14), actual);
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`); };
// Memory store = single process; production passes a PostgreSQL
// store via PraesidiumClient.create({ store }). ALWAYS await:
// memory answers synchronously, PostgreSQL returns promises.
const client = new PraesidiumClient();
const obligation = { tenantId: 'my-marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', // stable idempotency identity
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '' };

// 1. Register once: identity = tenant + businessReference.
const { obligation: made } = await client.createObligation(obligation);
// 2. PROTECT: the API attempt gets the one execution claim for this
// tenant + obligation in this store (same stable reference, via the gate).
const api = await client.authorizeAttempt(made.id, { channel: 'api' });
check('api', api.decision, 'ALLOW');
// >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
// >>> Praesidium holds no keys and never signs or submits.
// 3. Retries: DUPLICATE before second signing; changed amount: CONFLICT.
const attempt = (channel, amount) => client.evaluateAttempt(
  { ...obligation, amount: amount ?? obligation.amount }, { channel });
check('worker retry', (await attempt('worker-retry')).decision, 'DUPLICATE');
check('manual resend', (await attempt('manual-resend')).decision, 'DUPLICATE');
check('amount 500', (await attempt('manual-resend', '500')).decision, 'CONFLICT');
// 4. RECOVER: response lost → UNKNOWN held (unproven, not FAILED); retry refused.
await client.recordSubmission(made.id, { claimId: api.claimId,
  txHash: 'a1'.repeat(32), uncertain: true });
check('retry unknown', (await attempt('worker-retry')).decision, 'UNKNOWN');
// 5. VERIFY: evidence (simulated; production: verifySettlementOnLedger
//    vs Horizon) settles once; passport verifies offline.
const settled = await client.verifySettlement(made.id, { found: true, complete: true,
  operationMatches: true, hash: 'a1'.repeat(32), ledger: 1000001 /* simulated ledger, not a real Stellar ledger */, successful: true });
check('settlement', `${settled.status} ${settled.settlementAssurance}`,
  'VERIFIED RECEIPT_BOUND');
const passport = await client.exportPassport(made.id);
const integrity = 'integrity VERIFIED (authenticity AUTHENTICITY_UNVERIFIED)';
check('passport', verifyEvidencePassport(passport).ok ? integrity : 'INVALID', integrity);
console.log('PASS golden path: ALLOW → DUPLICATE → CONFLICT → UNKNOWN → VERIFIED');
