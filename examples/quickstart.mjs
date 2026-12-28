// Golden path — one payout obligation, protected end to end.
// Run: npm run example (offline; no keys, nothing signed/submitted).
// In your own project the import is the package name, exactly as here.
import { PraesidiumClient, verifyEvidencePassport }
  from 'stellar-praesidium';

// Memory store = single process; production passes a PostgreSQL
// store via PraesidiumClient.create({ store }). ALWAYS await:
// memory answers synchronously, PostgreSQL returns promises.
const client = new PraesidiumClient();
const obligation = { tenantId: 'my-marketplace',
  applicationId: 'payouts', businessReference: 'seller-1048-june',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '' };

// 1. Register once: identity = tenant + businessReference.
const { obligation: made } = await client.createObligation(obligation);
// 2. PROTECT: the API attempt gets the one execution claim.
const api = await client.authorizeAttempt(made.id, { channel: 'api' });
console.log('api          ', api.decision); // ALLOW
// >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
// >>> Praesidium holds no keys and never signs or submits.
// 3. Retries: DUPLICATE before second signing; changed amount: CONFLICT.
const attempt = (channel, amount) => client.evaluateAttempt(
  { ...obligation, amount: amount ?? obligation.amount }, { channel });
console.log('worker retry ', (await attempt('worker-retry')).decision);
console.log('manual resend', (await attempt('manual-resend')).decision);
console.log('amount 500   ', (await attempt('manual-resend', '500')).decision);
// 4. RECOVER: response lost → UNKNOWN held; retry refused.
await client.recordSubmission(made.id, { claimId: api.claimId,
  txHash: 'a1'.repeat(32), uncertain: true });
console.log('retry unknown', (await attempt('worker-retry')).decision);
// 5. VERIFY: evidence (simulated; production: verifySettlementOnLedger
//    vs Horizon) settles once; passport verifies offline.
const settled = await client.verifySettlement(made.id, { found: true,
  complete: true, operationMatches: true, hash: 'a1'.repeat(32),
  ledger: 6483203, successful: true });
console.log('settlement   ', settled.status, settled.settlementAssurance);
const passport = await client.exportPassport(made.id);
console.log('passport     ', verifyEvidencePassport(passport).ok
  ? 'integrity VERIFIED (authenticity AUTHENTICITY_UNVERIFIED)'
  : 'INVALID');
