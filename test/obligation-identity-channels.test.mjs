// Differentiation proof (27 Dec 2026): one business obligation
// keeps ONE identity across API, worker retry and manual retry —
// channel and request id are provenance, never identity. The same
// obligation can be claimed exactly once; a genuinely new business
// reference (recurring payout) is a new obligation and is allowed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PraesidiumClient, createObligation,
  verifyEvidencePassport } from '../src/obligation.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const terms = { tenantId: 'marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', payer: PAYER,
  beneficiary: SELLER, asset: 'XLM', amount: '250' };

test('one obligation identity across API/worker/manual channels', () => {
  // Identity is deterministic from tenant + business reference +
  // terms: every channel constructing it gets the same id/hash.
  const fromApi = createObligation(terms).obligation;
  const fromWorker = createObligation({ ...terms,
    amount: '250.0000000' }).obligation;
  const fromManual = createObligation(terms).obligation;
  assert.equal(fromWorker.id, fromApi.id);
  assert.equal(fromManual.id, fromApi.id);
  assert.equal(fromWorker.payloadHash, fromApi.payloadHash);

  const c = new PraesidiumClient();
  const decisions = [];
  for (const channel of ['api', 'worker-retry', 'manual-retry']) {
    // Each channel re-registers the same obligation (idempotent,
    // same id) and then attempts execution under its own channel.
    const made = c.createObligation(terms);
    assert.equal(made.obligation.id, fromApi.id);
    decisions.push(c.authorizeAttempt(made.obligation.id,
      { channel }).decision);
  }
  assert.deepEqual(decisions, ['ALLOW', 'DUPLICATE', 'DUPLICATE']);

  // Receipts keep channel provenance under the one identity.
  const rec = c.getAssuranceRecord(fromApi.id);
  assert.deepEqual(rec.receipts.map(r => r.channel),
    ['api', 'worker-retry', 'manual-retry']);
  assert.ok(rec.receipts.every(r => r.intentId === fromApi.id));
  const pv = verifyEvidencePassport(c.exportPassport(fromApi.id));
  assert.equal(pv.ok, true);
  assert.equal(pv.obligationId, fromApi.id);
});

test('changed terms conflict; new reference is a new obligation', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(terms);
  assert.equal(c.authorizeAttempt(obligation.id,
    { channel: 'api' }).decision, 'ALLOW');
  // Same identity, different amount: CONFLICT, never a second ALLOW.
  assert.equal(c.createObligation({ ...terms, amount: '500' }).code,
    'OBLIGATION_CONFLICT');
  // Legitimate recurring payout: new business reference, new
  // identity, allowed — protection is per obligation, not per
  // beneficiary/amount pair.
  const july = c.createObligation({ ...terms,
    businessReference: 'seller-1048-july' });
  assert.notEqual(july.obligation.id, obligation.id);
  assert.equal(c.authorizeAttempt(july.obligation.id,
    { channel: 'worker-retry' }).decision, 'ALLOW');
  // Another tenant reusing the reference is isolated, not blocked.
  const other = c.createObligation({ ...terms,
    tenantId: 'other-marketplace' });
  assert.notEqual(other.obligation.id, obligation.id);
  assert.equal(c.authorizeAttempt(other.obligation.id,
    { channel: 'manual-retry' }).decision, 'ALLOW');
});
