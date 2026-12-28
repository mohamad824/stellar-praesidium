import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBatchSafety, buildEvidenceTimeline, reconcileBatch,
  ExceptionQueue, PostgresExceptionQueue, exportAuditEvidence,
  verifyAuditEvidence } from '../src/batch-assurance.mjs';
import { canonicalPaymentIntent } from '../src/cross-channel-intent.mjs';
import { recordedLedgerTx, INTEGRATION_LABELS, runBatchIntegration }
  from '../scripts/batch-integration.mjs';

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
  // Explicit same-tenant existing obligation seeds the gate.
  const same = gate([entry()],
    { existing: [entry({ tenantId: 'market' })] });
  assert.equal(same.results[0].status, 'BLOCKED');
  // Explicit cross-tenant existing data must not block, overwrite,
  // or leak into this tenant's gate — the entry stays READY, and a
  // cross-tenant row listed first cannot shadow the same-tenant
  // claim that follows it.
  const cross = gate([entry()],
    { existing: [entry({ tenantId: 'other' })] });
  assert.equal(cross.results[0].status, 'READY');
  const shadow = gate([entry({ amount: '251.00' })],
    { existing: [entry({ tenantId: 'other', amount: '251.00' }),
        entry({ tenantId: 'market' })] });
  assert.equal(shadow.results[0].status, 'BLOCKED');
  assert.match(shadow.results[0].reasons[0], /conflicting payload/);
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
    ledgerEvidence: [{ successful: true, hash: 'a'.repeat(64), ledger: 9 }] })
    .status, 'SUCCESS');
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    ledgerEvidence: [{ successful: false, hash: 'b'.repeat(64), ledger: 9 }] }).status, 'FAILED');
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
  // MATCHED/DUPLICATED require a bound ledger identity: 64-hex hash,
  // positive ledger, and network agreement on both sides.
  const exp0 = { ...expected[0], network: 'testnet' };
  const dup = reconcileBatch([exp0], [
    { ...exp0, hash: 'a'.repeat(64), ledger: 100, successful: true },
    { ...exp0, hash: 'b'.repeat(64), ledger: 101, successful: true }]);
  assert.equal(dup.rows[0].status, 'DUPLICATED');
  const wrongIssuer = reconcileBatch([exp0],
    [{ ...exp0, asset: `USDC:${DEST}`,
      hash: 'c'.repeat(64), ledger: 100, successful: true }]);
  assert.equal(wrongIssuer.rows[0].status, 'MISMATCHED');
  const stroop = reconcileBatch([exp0],
    [{ ...exp0, amount: '250.0000001',
      hash: 'd'.repeat(64), ledger: 100, successful: true }]);
  assert.equal(stroop.rows[0].status, 'MISMATCHED');
});

test('reconcile: only successful===true settles; unknown is UNRESOLVED', () => {
  const { obligationId, ...attrs } = { ...expected[0],
    network: 'testnet' };
  const exp0 = { ...expected[0], network: 'testnet' };
  // Missing, null, and non-boolean flags are unknown evidence:
  // never MATCHED, never fully settled.
  for (const flag of [undefined, null, 'true', 1]) {
    const tx = { ...attrs, hash: 'a'.repeat(64), ledger: 100 };
    if (flag !== undefined) tx.successful = flag;
    const r = reconcileBatch([exp0], [tx]);
    assert.equal(r.rows[0].status, 'UNRESOLVED', `flag=${String(flag)}`);
    assert.equal(r.rows[0].hash, 'a'.repeat(64));
    assert.match(r.rows[0].detail, /successful flag is missing/);
    assert.equal(r.fullySettled, false);
    assert.equal(r.summary.MATCHED, 0);
    assert.equal(r.summary.UNRESOLVED, 1);
  }
  // A proven payment settles even when an unknown-status identical
  // payment sorts first; the unknown excess is not duplicate proof
  // and stays visible in unmatchedLedger.
  const mixed = reconcileBatch([exp0], [
    { ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: null },
    { ...attrs, hash: 'b'.repeat(64), ledger: 101, successful: true }]);
  assert.equal(mixed.rows[0].status, 'MATCHED');
  assert.equal(mixed.rows[0].hash, 'b'.repeat(64));
  assert.equal(mixed.unmatchedLedger.length, 1);
  assert.equal(mixed.unmatchedLedger[0].successful, null);
  // Unknown-status near payment (amount differs) proves neither
  // settlement nor mismatch.
  const near = reconcileBatch([exp0], [
    { ...attrs, amount: '251.00', hash: 'c'.repeat(64), ledger: 100 }]);
  assert.equal(near.rows[0].status, 'UNRESOLVED');
  // Two identical obligations, one proven + one unknown-status
  // payment: MATCHED + UNRESOLVED, not two MATCHED.
  const pair = reconcileBatch(
    [exp0, { ...exp0, obligationId: 'pay-1b' }],
    [{ ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true },
     { ...attrs, hash: 'b'.repeat(64), ledger: 101, successful: null }]);
  assert.deepEqual(pair.rows.map(r => r.status),
    ['MATCHED', 'UNRESOLVED']);
  // Delimiter collision: shifting '|' across the sender/destination
  // boundary (or inside memo text) must not collide two different
  // payments into one reconciliation key — length-prefixed fields.
  const shifted = reconcileBatch(
    [{ obligationId: 'p', sender: 'A|B', destination: 'C',
       asset: 'XLM', amount: '10', memo: 'x|y', network: 'testnet' }],
    [{ sender: 'A', destination: 'B|C', asset: 'XLM', amount: '10',
       memo: 'x|y', hash: 'd'.repeat(64), ledger: 100,
       network: 'testnet', successful: true }]);
  assert.notEqual(shifted.rows[0].status, 'MATCHED');
  const memoShifted = reconcileBatch(
    [{ obligationId: 'p', sender: SENDER, destination: DEST,
       asset: 'XLM', amount: '10', memo: 'a|10', network: 'testnet' }],
    [{ sender: SENDER, destination: DEST, asset: 'XLM',
       amount: '10', memo: 'a', hash: 'e'.repeat(64), ledger: 100,
       network: 'testnet', successful: true }]);
  assert.notEqual(memoShifted.rows[0].status, 'MATCHED');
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
  assert.deepEqual(ok.transition,
    { ok: true, from: 'OPEN', to: 'IN_REVIEW', reopened: false });
  // ACKNOWLEDGE once; repeating it is rejected with no new history.
  const ack = q.decide({ exceptionId: exception.id,
    operatorId: 'op-a', decision: 'ACKNOWLEDGE',
    secondOperatorId: 'op-b' });
  assert.equal(ack.exception.status, 'ACKNOWLEDGED');
  assert.equal(q.open().length, 0);
  const repeat = q.decide({ exceptionId: exception.id,
    operatorId: 'op-a', decision: 'ACKNOWLEDGE',
    secondOperatorId: 'op-b' });
  assert.equal(repeat.ok, false);
  assert.equal(repeat.code, 'ALREADY_ACKNOWLEDGED');
  assert.equal(q.history.length, 2);
  // Reopen is valid: a non-ACKNOWLEDGE decision resumes review.
  const reopened = q.decide({ exceptionId: exception.id,
    operatorId: 'op-b', decision: 'REQUEST_EVIDENCE',
    secondOperatorId: 'op-a' });
  assert.equal(reopened.ok, true);
  assert.equal(reopened.transition.reopened, true);
  assert.equal(reopened.exception.status, 'IN_REVIEW');
  assert.equal(q.open().length, 1);
  assert.equal(q.history.length, 3);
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

test('reconcile: DUPLICATED from ledger attributes, no obligationId', () => {
  // Real Stellar transactions carry no internal obligationId: strip
  // it from the ledger rows entirely.
  const { obligationId, ...attrs } = { ...expected[0],
    network: 'testnet' };
  const exp0 = { ...expected[0], network: 'testnet' };
  const dup = reconcileBatch([exp0], [
    { ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true },
    { ...attrs, hash: 'b'.repeat(64), ledger: 101, successful: true }]);
  assert.equal(dup.rows[0].status, 'DUPLICATED');
  assert.equal(dup.rows[0].excessCount, 1);
  assert.deepEqual(dup.rows[0].duplicateHashes, ['b'.repeat(64)]);
  assert.equal(dup.unmatchedLedger.length, 0);
  // Two identical expected obligations + two identical ledger
  // payments = legitimate recurring payouts, both MATCHED.
  const pair = reconcileBatch(
    [exp0, { ...exp0, obligationId: 'pay-1b' }],
    [{ ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true },
     { ...attrs, hash: 'b'.repeat(64), ledger: 101, successful: true }]);
  assert.deepEqual(pair.rows.map(r => r.status), ['MATCHED', 'MATCHED']);
  // Same hash listed twice is duplicate evidence, not a duplicate
  // payment; a failed excess attempt is not a duplicate either.
  const sameHash = reconcileBatch([exp0], [
    { ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true },
    { ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true }]);
  assert.equal(sameHash.rows[0].status, 'MATCHED');
  const failedExcess = reconcileBatch([exp0], [
    { ...attrs, hash: 'a'.repeat(64), ledger: 100, successful: true },
    { ...attrs, hash: 'b'.repeat(64), ledger: 101, successful: false }]);
  assert.equal(failedExcess.rows[0].status, 'MATCHED');
  // Recorded real-testnet ledger row (no obligationId) reconciles.
  const recorded = reconcileBatch(
    [{ obligationId: 'seller-1048-e2e', sender: recordedLedgerTx().sender,
       destination: recordedLedgerTx().destination, asset: 'XLM',
       amount: '1', memo: recordedLedgerTx().memo }],
    [recordedLedgerTx()]);
  assert.equal(recorded.rows[0].status, 'MATCHED');
  assert.match(INTEGRATION_LABELS.ledgerEvidence, /REAL TESTNET RECORDED/);
  assert.equal(INTEGRATION_LABELS.pilot, 0);
});

test('memo non-text: type+value bound in identity, gate, reconcile', () => {
  const base = { tenantId: 'market', obligationId: 'pay-1',
    sender: SENDER, destination: DEST, asset: 'XLM', amount: '10' };
  const idMemo = canonicalPaymentIntent(
    { ...base, memoType: 'id', memo: '0001048' });
  const textMemo = canonicalPaymentIntent(
    { ...base, memoType: 'text', memo: '1048' });
  assert.equal(idMemo.ok, true);
  assert.equal(idMemo.canonical.memo, '1048');
  assert.notEqual(idMemo.canonicalPayloadHash,
    textMemo.canonicalPayloadHash);
  assert.equal(canonicalPaymentIntent(
    { ...base, memoType: 'id', memo: '1049' }).canonicalPayloadHash
    === idMemo.canonicalPayloadHash, false);
  // Batch gate: same obligation, memo type changed = BLOCKED
  // conflict; identical typed memo under a new obligation = REVIEW.
  const r = gate([
    entry({ memoType: 'id', memo: '1048' }),
    entry({ memoType: 'text', memo: '1048' }),
    entry({ obligationId: 'pay-2', memoType: 'id', memo: '1048' }),
    entry({ obligationId: 'pay-3', memoType: 'id', memo: '1049' })]);
  assert.deepEqual(r.results.map(x => x.status),
    ['READY', 'BLOCKED', 'REVIEW', 'READY']);
  // Reconcile: id memo matches only id memo; hash memo matches the
  // Horizon base64 form of the same 32 bytes.
  const exp = [{ obligationId: 'p', sender: SENDER, destination: DEST,
    asset: 'XLM', amount: '10', memoType: 'id', memo: '1048',
    network: 'testnet' }];
  const tx = { sender: SENDER, destination: DEST, asset: 'XLM',
    amount: '10', hash: 'a'.repeat(64), ledger: 100,
    network: 'testnet', successful: true };
  assert.equal(reconcileBatch(exp,
    [{ ...tx, memoType: 'id', memo: '1048' }]).rows[0].status, 'MATCHED');
  assert.notEqual(reconcileBatch(exp,
    [{ ...tx, memoType: 'text', memo: '1048' }]).rows[0].status, 'MATCHED');
  const hashHex = 'ab'.repeat(32);
  const hashB64 = Buffer.from(hashHex, 'hex').toString('base64');
  const expHash = [{ ...exp[0], memoType: 'hash', memo: hashHex }];
  assert.equal(reconcileBatch(expHash,
    [{ ...tx, memoType: 'hash', memo: hashB64 }]).rows[0].status,
    'MATCHED');
});

test('audit export: CSV tamper and CSV swap fail verification', () => {
  const reconciliation = reconcileBatch(expected,
    [{ ...expected[0], hash: 'b'.repeat(64), ledger: 100,
      successful: true }]);
  const pkg = exportAuditEvidence({ reconciliation, exportedAtMs: 1000 });
  assert.equal(verifyAuditEvidence(pkg).ok, true);
  const tampered = { ...pkg, csv: pkg.csv.replace('MATCHED', 'MISSING') };
  assert.equal(verifyAuditEvidence(tampered).code, 'CSV_MISMATCH');
  const other = exportAuditEvidence({
    reconciliation: reconcileBatch(expected, []), exportedAtMs: 1000 });
  assert.equal(verifyAuditEvidence({ ...pkg, csv: other.csv }).code,
    'CSV_MISMATCH');
  assert.equal(verifyAuditEvidence({ ...pkg, csv: undefined }).code,
    'CSV_MISMATCH');
});

test('postgres exception queue + batch integration (CI-gated)',
  async (t) => {
    const url = process.env.PRAESIDIUM_PG_URL;
    if (!url) {
      if (process.env.PRAESIDIUM_PG_REQUIRE === '1')
        throw new Error('PRAESIDIUM_PG_REQUIRE=1 but PRAESIDIUM_PG_URL unset');
      t.skip('PRAESIDIUM_PG_URL unset (CI runs it against postgres:17)');
      return;
    }
    const pg = (await import('pg')).default;
    const tenantId = `batch-test-${Date.now()}-${Math.random()
      .toString(36).slice(2, 8)}`;
    const poolA = new pg.Pool({ connectionString: url });
    const poolB = new pg.Pool({ connectionString: url });
    try {
      const opts = { tenantId, authorizedOperators: ['op-a', 'op-b'],
        requireSecondOperator: true };
      const qa = new PostgresExceptionQueue(poolA, opts);
      await qa.init();
      const { exception } = await qa.enqueue({ obligationId: 'pay-1',
        kind: 'UNKNOWN', reason: 'response lost' });
      // Cross-instance: B sees and decides; concurrent decisions
      // serialize into one hash chain, neither is lost.
      const qb = new PostgresExceptionQueue(poolB, opts);
      assert.equal((await qb.open()).length, 1);
      const [d1, d2] = await Promise.all([
        qa.decide({ exceptionId: exception.id, operatorId: 'op-a',
          decision: 'REQUEST_EVIDENCE', secondOperatorId: 'op-b' }),
        qb.decide({ exceptionId: exception.id, operatorId: 'op-b',
          decision: 'ESCALATE', secondOperatorId: 'op-a' })]);
      assert.equal(d1.ok && d2.ok, true);
      assert.notEqual(d1.record.seq, d2.record.seq);
      // Unauthorized + cross-tenant are denied, history unchanged.
      assert.equal((await qa.decide({ exceptionId: exception.id,
        operatorId: 'stranger', decision: 'ESCALATE',
        secondOperatorId: 'op-b' })).code, 'UNAUTHORIZED_OPERATOR');
      const otherTenant = new PostgresExceptionQueue(poolB,
        { ...opts, tenantId: `${tenantId}-other` });
      assert.equal((await otherTenant.open()).length, 0);
      assert.equal((await otherTenant.decide({
        exceptionId: exception.id, operatorId: 'op-a',
        decision: 'ESCALATE', secondOperatorId: 'op-b' })).code,
        'EXCEPTION_NOT_FOUND');
      assert.equal((await qa.enqueue({ obligationId: 'x',
        kind: 'UNKNOWN', reason: 'r', tenantId: 'other' })).code,
        'CROSS_TENANT_DENIED');
      // Restart: fresh instance re-reads queue + verified history.
      const restarted = new PostgresExceptionQueue(poolB, opts);
      assert.equal((await restarted.history()).length, 2);
      assert.equal((await restarted.verifyHistory()).ok, true);
      assert.equal((await restarted.open())[0].status, 'IN_REVIEW');
      // Explicit transitions: ACKNOWLEDGE once, repeat rejected
      // with history unchanged, reopen via ESCALATE is valid.
      const ack = await restarted.decide({
        exceptionId: exception.id, operatorId: 'op-a',
        decision: 'ACKNOWLEDGE', secondOperatorId: 'op-b' });
      assert.equal(ack.exception.status, 'ACKNOWLEDGED');
      assert.equal((await restarted.open()).length, 0);
      assert.equal((await restarted.decide({
        exceptionId: exception.id, operatorId: 'op-a',
        decision: 'ACKNOWLEDGE', secondOperatorId: 'op-b' })).code,
        'ALREADY_ACKNOWLEDGED');
      assert.equal((await restarted.history()).length, 3);
      const reopened = await restarted.decide({
        exceptionId: exception.id, operatorId: 'op-b',
        decision: 'ESCALATE', secondOperatorId: 'op-a' });
      assert.equal(reopened.transition.reopened, true);
      assert.equal(reopened.exception.status, 'IN_REVIEW');
      assert.equal((await restarted.history()).length, 4);
      assert.equal((await restarted.verifyHistory()).ok, true);
      console.log('JS PG EXCEPTION QUEUE EXECUTED: durable, atomic, '
        + 'tenant-isolated, restart re-read');
      // Full batch integration: gate -> PG cross-channel claim ->
      // durable queue -> recorded real-testnet ledger -> audit.
      const r = await runBatchIntegration(url);
      assert.deepEqual(r.decisions,
        ['ALLOW', 'DUPLICATE', 'DUPLICATE', 'CONFLICT']);
      assert.equal(r.duplicateExcessSimulation, 'DUPLICATED');
      console.log('JS PG BATCH INTEGRATION EXECUTED: batch -> claim '
        + '-> queue -> recorded ledger -> audit export');
    } finally {
      await poolA.end().catch(() => {});
      await poolB.end().catch(() => {});
    }
  });
