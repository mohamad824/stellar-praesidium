// E2E external workflow: real SDK + external signer/submitter in a
// separate OS process on testnet; Praesidium side holds no keys,
// never signs, never submits. Offline tests pin the boundary and the
// recorded real-testnet evidence; the live run is
// `node scripts/demo-e2e-external.mjs` (operator-run, pilot 0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyLedgerEvidence }
  from '../scripts/demo-e2e-external.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('e2e external: Praesidium side never holds keys/signs/submits', () => {
  const src = read('scripts/demo-e2e-external.mjs');
  assert.doesNotMatch(src,
    /Keypair|fromSecret|submitTransaction|\.sign\(/);
  assert.match(src, /external-operator-workflow\.mjs/);
  assert.match(src, /spawn\(process\.execPath/);
  // Signing lives only in the external operator process.
  const ext = read('scripts/external-operator-workflow.mjs');
  assert.match(ext, /NOT Praesidium code/);
  assert.match(ext, /tx\.sign\(acct\.kp\)/);
  assert.match(ext, /submitTransaction/);
  assert.match(ext, /secretsExported: false/);
  // Sequence allocation: loaded once, then counted up per account —
  // never reloaded per prepare (which gave every channel the same
  // sequence, distinguishable only by hash/timebounds).
  assert.match(ext, /nextSequence/);
  assert.match(ext, /acct\.nextSequence \+= 1n/);
  assert.match(ext, /response-loss-after-submission/);
  assert.match(ext, /not a network-failure test/);
  assert.doesNotMatch(src, /validForSeconds: 300 \+ i/);
  assert.doesNotMatch(read('src/index.mjs'),
    /external-operator-workflow/);
});

test('e2e external: ledger evidence binds only on exact match', () => {
  const obligation = { sender: 'GSENDER', destination: 'GDEST',
    asset: 'XLM', amount: '1', memo: 'seller-1048-x' };
  const tx = { successful: true, source_account: 'GSENDER',
    memo: 'seller-1048-x', ledger: 6465017 };
  const ops = [{ type: 'payment', to: 'GDEST',
    asset_type: 'native', amount: '1.0000000' }];
  assert.equal(verifyLedgerEvidence(tx, ops, obligation).ok, true);
  for (const bad of [
    { ...tx, successful: false },
    { ...tx, source_account: 'GOTHER' },
    { ...tx, memo: 'other' },
  ]) assert.equal(verifyLedgerEvidence(bad, ops, obligation).ok, false);
  for (const badOps of [
    [{ ...ops[0], to: 'GOTHER' }],
    [{ ...ops[0], amount: '2.0000000' }],
    [{ ...ops[0], asset_type: 'credit_alphanum4' }],
    [ops[0], ops[0]],
    [],
  ]) assert.equal(
    verifyLedgerEvidence(tx, badOps, obligation).ok, false);
});

test('e2e external: recorded evidence is real testnet, non-custodial', () => {
  const ev = JSON.parse(read('docs/e2e-external-workflow-evidence.json'));
  assert.match(ev.label, /REAL TESTNET/);
  assert.match(ev.label, /pilot 0/);
  assert.match(ev.settledTxHash, /^[0-9a-f]{64}$/);
  assert.ok(Number.isSafeInteger(ev.ledger) && ev.ledger > 0);
  assert.match(ev.horizon,
    /horizon-testnet\.stellar\.org\/transactions\//);
  assert.equal(ev.successfulPaymentsForObligation, 1);
  assert.equal(ev.unknownHeld, true);
  assert.equal(ev.blindRetryRefused, true);
  assert.equal(ev.conflictDecision, 'CONFLICT');
  assert.deepEqual(ev.decisions.map(d => d.decision),
    ['ALLOW', 'DUPLICATE', 'DUPLICATE']);
  // Distinct consecutive valid sequences: the duplicates were
  // genuinely executable alternatives, not same-sequence copies.
  const seqs = ev.decisions.map(d => BigInt(d.sequence));
  assert.equal(seqs[1], seqs[0] + 1n);
  assert.equal(seqs[2], seqs[0] + 2n);
  assert.equal(new Set(ev.decisions.map(d => d.preparedHash)).size, 3);
  // Control arm: without Praesidium both alternatives executed.
  assert.equal(ev.controlArm.guardApplied, false);
  assert.equal(ev.controlArm.successfulPaymentsForObligation, 2);
  assert.equal(ev.controlArm.submitted.length, 2);
  const cseqs = ev.controlArm.submitted.map(c => BigInt(c.sequence));
  assert.equal(cseqs[1], cseqs[0] + 1n);
  for (const c of ev.controlArm.submitted) {
    assert.match(c.hash, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(c.ledger) && c.ledger > 0);
  }
  assert.notEqual(ev.controlArm.submitted[0].hash,
    ev.controlArm.submitted[1].hash);
  // Timeout honesty: response loss after submission, not a
  // network-failure test.
  assert.match(ev.timeoutModel, /response-loss-after-submission/);
  assert.match(ev.timeoutModel, /not a network-failure test/);
  assert.match(ev.label, /not a network-failure test/);
  assert.equal(ev.boundary.praesidiumHoldsKeys, false);
  assert.equal(ev.boundary.signedByPraesidium, 0);
  assert.equal(ev.boundary.submittedByPraesidium, 0);
  assert.equal(ev.receiptChainVerified, true);
  assert.doesNotMatch(JSON.stringify(ev), /\bS[A-Z2-7]{55}\b/);
  assert.match(read('compare.html'), /demo-e2e-external\.mjs/);
  assert.match(read('docs/SCRIPTS.md'), /demo-e2e-external\.mjs/);
});
