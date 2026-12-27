// Rust–JavaScript differential fixtures (27 Dec 2026): the SAME
// test-vectors/intent-differential.json is consumed here and by
// rust/tests/intent_differential.rs. Canonicalization, amount
// normalization, asset/issuer handling, destination validation,
// decision semantics, recovery semantics and receipt hashing must
// agree byte-for-byte, or one of the two suites fails. This is
// operator-run parity evidence, not independent validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalPaymentIntent, decideIntent, assessRecovery,
  sealDecisionReceipt, verifyDecisionReceipt }
  from '../src/cross-channel-intent.mjs';

const fx = JSON.parse(readFileSync(
  new URL('../test-vectors/intent-differential.json', import.meta.url),
  'utf8'));

test('differential fixtures: canonical identity (JS side)', () => {
  assert.ok(fx.canonical.length >= 15);
  for (const c of fx.canonical) {
    const r = canonicalPaymentIntent({ ...fx.base, ...c.mutate });
    assert.equal(r.ok, c.expect.ok, c.name);
    if (!r.ok) continue;
    if (c.expect.intentId) assert.equal(r.intentId, c.expect.intentId, c.name);
    if (c.expect.canonicalPayloadHash)
      assert.equal(r.canonicalPayloadHash,
        c.expect.canonicalPayloadHash, c.name);
    if (c.expect.amountStroops)
      assert.equal(r.canonical.amountStroops,
        c.expect.amountStroops, c.name);
    if (c.expect.asset) assert.equal(r.canonical.asset, c.expect.asset, c.name);
  }
});

test('differential fixtures: decisions + recovery + receipt (JS side)', () => {
  const baseCanon = canonicalPaymentIntent(fx.base);
  for (const d of fx.decisions) {
    const existing = d.existingState === null ? null : {
      canonical: baseCanon.canonical, state: d.existingState,
      generation: 1, claimId: 'claim-fixture' };
    const canon = canonicalPaymentIntent({ ...fx.base, ...d.mutate });
    assert.equal(canon.ok, true, d.name);
    const r = decideIntent(existing, canon, { channel: 'api', nowMs: 1 });
    assert.equal(r.decision, d.expect.decision, d.name);
    assert.equal(r.reasonCode, d.expect.reasonCode, d.name);
    assert.deepEqual(r.conflictFields ?? [], d.expect.conflictFields, d.name);
  }
  for (const rc of fx.recovery) {
    const r = assessRecovery(rc.hasRecord ? { state: 'UNKNOWN' } : null,
      rc.evidence);
    assert.equal(r.outcome, rc.expect.outcome, rc.name);
    assert.equal(r.reasonCode, rc.expect.reasonCode, rc.name);
  }
  const receipt = sealDecisionReceipt(fx.receipt.fields,
    fx.receipt.prevReceiptHash);
  assert.equal(receipt.receiptHash, fx.receipt.expectReceiptHash);
  assert.equal(verifyDecisionReceipt(receipt).ok, true);
  assert.equal(verifyDecisionReceipt(
    { ...receipt, decision: 'DUPLICATE' }).ok, false,
    'tampered receipt decision rejected');
});
