#!/usr/bin/env node
// 90-second central demonstration (SIMULATION, real decision code):
// One marketplace. 1,000 seller obligations. Three execution channels.
// One assurance layer. Recorded testnet evidence stays separate in
// docs/e2e-external-workflow-evidence.json — nothing here is live.
import { PraesidiumClient, verifyEvidencePassport,
  runNecessityExperiment } from '../src/obligation.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const client = new PraesidiumClient();
const counts = { ALLOW: 0, DUPLICATE: 0, CONFLICT: 0, UNKNOWN: 0 };
let firstId = null; let firstClaim = null;
for (let i = 1; i <= 1000; i++) {
  const { obligation } = client.createObligation({
    tenantId: 'marketplace', applicationId: 'payouts',
    businessReference: `seller-${i}-june`, payer: PAYER,
    beneficiary: SELLER, asset: 'XLM', amount: '50' });
  if (i === 1) firstId = obligation.id;
  const api = client.authorizeAttempt(obligation.id, { channel: 'api' });
  if (i === 1) firstClaim = api.claimId;
  counts[api.decision]++;
  if (i <= 140) counts[client.authorizeAttempt(obligation.id,
    { channel: 'worker-retry' }).decision]++;
  if (i <= 10) {
    const changed = client.createObligation({
      tenantId: 'marketplace', applicationId: 'payouts',
      businessReference: `seller-${i}-june`, payer: PAYER,
      beneficiary: SELLER, asset: 'XLM', amount: '500' });
    if (!changed.ok) counts.CONFLICT++;
  }
}
// One obligation goes UNKNOWN; unsafe retry is held, passport exported.
client.recordSubmission(firstId,
  { claimId: firstClaim, txHash: 'c'.repeat(64), uncertain: true });
counts[client.authorizeAttempt(firstId,
  { channel: 'manual-retry' }).decision]++;
const passport = client.exportPassport(firstId);
const verified = verifyEvidencePassport(passport);
const experiment = runNecessityExperiment();

console.log('Stellar Praesidium — Payment Assurance Layer (SIMULATION)');
console.log('1,000 seller obligations · api/worker/manual channels');
console.log(`ALLOW ${counts.ALLOW} · DUPLICATE blocked ${counts.DUPLICATE}`
  + ` · CONFLICT ${counts.CONFLICT} · UNKNOWN held ${counts.UNKNOWN}`);
console.log(`Evidence passport: ${verified.ok ? 'valid' : 'INVALID'}`
  + ` · settlement ${passport.settlement.status}`
  + ' (no ledger evidence in this simulation — never claimed settled)');
console.log('BEFORE (per-request idempotency): '
  + `${experiment.baseline.duplicateObligationsAccepted} duplicate `
  + 'obligations accepted in the necessity workload');
console.log('AFTER (obligation assurance): '
  + `${experiment.praesidium.duplicateObligationsAccepted} duplicate `
  + 'obligations accepted; duplicates blocked before signing');
if (counts.ALLOW !== 1000 || counts.DUPLICATE !== 140
    || counts.CONFLICT !== 10 || counts.UNKNOWN !== 1 || !verified.ok)
  process.exit(1);
