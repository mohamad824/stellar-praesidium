// Master upgrade (28 Dec 2026): real weaknesses found by audit, one
// per pillar. VERIFY: canonicalJson silently collided NaN/Infinity
// with null and Date with {} — distinct receipts could share a hash
// input. PROTECT: decide/transition accepted a non-finite clock and
// object channels, sealing malformed receipts after store mutation.
// RECOVER: the evidence timeline reported SUCCESS when proven-success
// and proven-failure evidence were both attached, and accepted a
// bare successful flag with no hash/ledger as settlement proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJson, appendEntry, verifyChain } from '../src/chain.mjs';
import { canonicalPaymentIntent, decideIntent, transitionIntent,
  sealDecisionReceipt, verifyDecisionReceipt, verifyDecisionChain }
  from '../src/cross-channel-intent.mjs';
import { buildEvidenceTimeline } from '../src/batch-assurance.mjs';

test('VERIFY canonicalJson fails closed instead of colliding values', () => {
  assert.throws(() => canonicalJson({ a: NaN }), TypeError);
  assert.throws(() => canonicalJson({ a: Infinity }), TypeError);
  assert.throws(() => canonicalJson({ a: undefined }), TypeError);
  assert.throws(() => canonicalJson({ a: new Date(0) }), TypeError);
  assert.throws(() => canonicalJson({ a: 1n }), TypeError);
  const circ = {}; circ.self = circ;
  assert.throws(() => canonicalJson(circ), TypeError);
  assert.equal(canonicalJson({ b: 1, a: [true, null, 'x'] }),
    '{"a":[true,null,"x"],"b":1}');
  // A malformed in-memory chain entry verifies false, never throws.
  const chain = appendEntry([], { type: 't', payload: { a: 1 }, atMs: 1 });
  const bad = [{ ...chain[0], payload: { a: NaN } }];
  assert.equal(verifyChain(bad, { nowMs: 2 }).ok, false);
});

const canon = () => canonicalPaymentIntent({
  tenantId: 'market', obligationId: 'seller-1',
  sender: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  destination: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
  asset: 'XLM', amount: '10', network: 'testnet', memo: '' });

test('PROTECT non-finite clock and object channel refuse before claim', () => {
  const c = canon(); assert.equal(c.ok, true, JSON.stringify(c));
  assert.throws(() => decideIntent(null, c, { nowMs: NaN }), TypeError);
  assert.throws(() => decideIntent(null, c, { channel: {} }), TypeError);
  const d = decideIntent(null, c, { nowMs: 1000 });
  assert.equal(d.decision, 'ALLOW');
  assert.throws(() => transitionIntent(d.record, 'UNKNOWN',
    { claimId: d.claimId, nowMs: Infinity }), TypeError);
});

test('VERIFY decision receipts refuse malformed fields, verify strict', () => {
  assert.throws(() => sealDecisionReceipt({ seq: 0, decision: 'ALLOW',
    reasonCode: 'X', timestampMs: NaN }), TypeError);
  assert.throws(() => sealDecisionReceipt({ seq: 0, decision: 'ALLOW',
    reasonCode: 'X', timestampMs: 1, channel: {} }), TypeError);
  const r = sealDecisionReceipt({ seq: 0, decision: 'ALLOW',
    reasonCode: 'FIRST_CLAIM', timestampMs: 1, channel: 'api' });
  assert.equal(verifyDecisionReceipt(r).ok, true);
  assert.equal(verifyDecisionReceipt({ ...r, evidenceRefs: [42] }).ok, false);
  assert.equal(verifyDecisionChain([r, null]).ok, false);
});

test('RECOVER timeline: contradictory or unbound evidence stays UNKNOWN', () => {
  const ok = { successful: true, hash: 'a'.repeat(64), ledger: 9 };
  const bad = { successful: false, hash: 'b'.repeat(64), ledger: 10 };
  const both = buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1 }], ledgerEvidence: [ok, bad] });
  assert.equal(both.status, 'UNKNOWN');
  assert.equal(both.contradictory, true);
  assert.equal(both.blindRetryAllowed, false);
  // Bare successful flag, no hash/ledger: proves nothing.
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1 }],
    ledgerEvidence: [{ successful: true }] }).status, 'UNKNOWN');
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1 }], ledgerEvidence: [ok] }).status, 'SUCCESS');
});
