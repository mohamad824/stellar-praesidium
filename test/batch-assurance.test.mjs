import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBatchSafety, buildEvidenceTimeline, reconcileBatch,
  ExceptionQueue, exportAuditEvidence, verifyAuditEvidence }
  from '../src/batch-assurance.mjs';

const SENDER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const DEST = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const DEST2 = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEGWF';
const ISSUER = DEST2;
const entry = (over = {}) => ({ obligationId: 'pay-1', sender: SENDER,
  destination: DEST, asset: `USDC:${ISSUER}`, amount: '250.00',
  memo: 'june', ...over });
const gate = (entries, over = {}) =>
  validateBatchSafety(entries, { tenantId: 'market', ...over });

test('batch gate: ready, duplicate blocked, conflict blocked', () => {
  const r = gate([entry(), entry(),
    entry({ amount: '251.00' }), entry({ obligationId: 'pay-2' })]);
  assert.deepEqual(r.results.map(x => x.status),
    ['READY', 'BLOCKED', 'BLOCKED', 'REVIEW']);
  assert.match(r.results[1].reasons[0], /duplicate obligation/);
  assert.match(r.results[2].reasons[0], /conflicting payload/);
  assert.equal(r.batchReady, false);
});

test('batch gate: issuer, precision, memo, muxed, cross-tenant', () => {
  const muxed = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';
  const r = gate([
    entry({ obligationId: 'a', asset: 'USDC' }),
    entry({ obligationId: 'b', amount: '1.00000001' }),
    entry({ obligationId: 'c', memoType: 'id', memo: 'not-a-number' }),
    entry({ obligationId: 'd', destination: muxed, memo: '' }),
    entry({ obligationId: 'e', tenantId: 'other' }),
    entry({ obligationId: 'f', destination: 'GINVALID' }),
  ]);
  assert.deepEqual(r.results.map(x => x.status),
    ['BLOCKED', 'BLOCKED', 'BLOCKED', 'READY', 'BLOCKED', 'BLOCKED']);
  assert.match(r.results[0].reasons.join(), /issuer/);
  assert.match(r.results[1].reasons.join(), /amount/);
});

test('batch gate: existing claimed obligation blocks cross-channel', () => {
  const r = gate([entry()], { existing: [entry()] });
  assert.equal(r.results[0].status, 'BLOCKED');
});

test('timeline: pending, unknown never failed, success, failed', () => {
  assert.equal(buildEvidenceTimeline({ obligationId: 'x' }).status,
    'PENDING');
  const u = buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1, channel: 'api' }] });
  assert.equal(u.status, 'UNKNOWN');
  assert.equal(u.blindRetryAllowed, false);
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1 }],
    ledgerEvidence: [{ successful: true, hash: 'h', ledger: 9 }] })
    .status, 'SUCCESS');
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    ledgerEvidence: [{ successful: false }] }).status, 'FAILED');
});

const expected = [
  { obligationId: 'pay-1', sender: SENDER, destination: DEST,
    asset: `USDC:${ISSUER}`, amount: '250.00', memo: 'june' },
  { obligationId: 'pay-2', sender: SENDER, destination: DEST,
    asset: 'XLM', amount: '10', memo: '' },
  { obligationId: 'pay-3', sender: SENDER, destination: DEST2,
    asset: 'XLM', amount: '5', memo: '' },
];
test('reconcile: matched, missing, partial, deterministic', () => {
  const txs = [{ ...expected[0], hash: 'b'.repeat(64), ledger: 100,
    successful: true }];
  const r = reconcileBatch(expected, txs);
  assert.deepEqual(r.rows.map(x => x.status),
    ['MATCHED', 'MISSING', 'MISSING']);
  assert.equal(r.partialSettlement, true);
  assert.deepEqual(reconcileBatch(expected, txs), r);
});

test('reconcile: duplicated, mismatched issuer, 1-stroop mismatch', () => {
  const dup = reconcileBatch([expected[0]], [
    { ...expected[0], hash: 'a'.repeat(64), successful: true },
    { ...expected[0], hash: 'b'.repeat(64), successful: true }]);
  assert.equal(dup.rows[0].status, 'DUPLICATED');
  const wrongIssuer = reconcileBatch([expected[0]],
    [{ ...expected[0], asset: `USDC:${DEST}`,
      hash: 'c'.repeat(64), successful: true }]);
  assert.equal(wrongIssuer.rows[0].status, 'MISMATCHED');
  const stroop = reconcileBatch([expected[0]],
    [{ ...expected[0], amount: '250.0000001',
      hash: 'd'.repeat(64), successful: true }]);
  assert.equal(stroop.rows[0].status, 'MISMATCHED');
});

test('exception queue: auth, second operator, no fabricated settlement', () => {
  const q = new ExceptionQueue({ tenantId: 'market',
    authorizedOperators: ['op-a', 'op-b'],
    requireSecondOperator: true });
  const { exception } = q.enqueue({ obligationId: 'pay-1',
    kind: 'UNKNOWN', reason: 'response lost' });
  assert.equal(q.enqueue({ obligationId: 'x', kind: 'UNKNOWN',
    reason: 'r', tenantId: 'other' }).code, 'CROSS_TENANT_DENIED');
  assert.equal(q.decide({ exceptionId: exception.id,
    operatorId: 'op-a', decision: 'MARK_SETTLED',
    secondOperatorId: 'op-b' }).code, 'DECISION_NOT_ALLOWED');
  assert.equal(q.decide({ exceptionId: exception.id,
    operatorId: 'stranger', decision: 'ESCALATE',
    secondOperatorId: 'op-b' }).code, 'UNAUTHORIZED_OPERATOR');
  assert.equal(q.decide({ exceptionId: exception.id,
    operatorId: 'op-a', decision: 'ESCALATE' }).code,
    'SECOND_OPERATOR_REQUIRED');
  const ok = q.decide({ exceptionId: exception.id, operatorId: 'op-a',
    decision: 'APPROVE_RECOVERY_INVESTIGATION',
    secondOperatorId: 'op-b' });
  assert.equal(ok.ok, true);
  assert.equal(ok.settlementFabricated, false);
  assert.equal(q.history.length, 1);
});

test('audit export: csv, scrub secrets, tamper and stale detected', () => {
  const reconciliation = reconcileBatch(expected,
    [{ ...expected[0], hash: 'b'.repeat(64), ledger: 100,
      successful: true }]);
  const pkg = exportAuditEvidence({ reconciliation,
    batch: { apiKey: 'should-not-appear' }, exportedAtMs: 1000 });
  assert.match(pkg.csv, /pay-1.*MATCHED/);
  assert.doesNotMatch(JSON.stringify(pkg), /should-not-appear/);
  assert.equal(verifyAuditEvidence(pkg).ok, true);
  const tampered = structuredClone(pkg);
  tampered.reconciliation.rows[0].status = 'MISSING';
  assert.equal(verifyAuditEvidence(tampered).code, 'EVIDENCE_ALTERED');
  assert.equal(verifyAuditEvidence(pkg,
    { nowMs: 1000 + 10_000, maxAgeMs: 5000 }).stale, true);
});
