// 28 Dec 2026 — Zul order package:
// 1. Realistic operator payout scenario validated end to end across
//    the three pillars (PROTECT batch gate + cross-channel claim,
//    RECOVER UNKNOWN hold + exception queue, VERIFY reconciliation
//    + sealed audit export + passport). SIMULATION data, real
//    engines; pilot stays 0.
// 2. SDP baseline integration: the reference adapter is public API,
//    async-safe on a Promise-returning store, one ALLOW then
//    DUPLICATE, changed terms CONFLICT, status never proof.
// 3. Audit regressions: REST idempotency race, reconciler false
//    settlement, operator-batch amount-reformat duplicate, audit
//    export secret scrub + CSV formula injection, shadow replay
//    proven-failed retry + BOM/duplicate CSV header.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sdk from '../src/index.mjs';
import { createRestHandler } from '../src/rest.mjs';
import { reconcile } from '../src/engines/reconciler.mjs';
import { classifyOperatorBatch } from '../src/operator.mjs';
import { parseShadowReplayCsv, runShadowReplay }
  from '../src/shadow-replay.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const SELLER2 = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEGWF';
const ISSUER = SELLER2;
const HASH = 'b'.repeat(64);

test('operator scenario: batch gate -> claim -> UNKNOWN -> exception '
  + '-> reconcile -> audit export -> passport (SIMULATION)', async () => {
  const tenantId = 'marketplace-june';
  // PROTECT (batch): a duplicate row and a changed-amount row are
  // blocked before any execution; clean rows are READY/REVIEW.
  const entry = (over = {}) => ({ obligationId: 'seller-1048-june',
    sender: PAYER, destination: SELLER, asset: `USDC:${ISSUER}`,
    amount: '250.00', memo: 'june', ...over });
  const gate = sdk.validateBatchSafety(
    [entry(), entry(), entry({ amount: '500.00' }),
      entry({ obligationId: 'seller-2049-june',
        destination: SELLER2, amount: '80.00' })],
    { tenantId });
  assert.deepEqual(gate.results.map(r => r.status),
    ['READY', 'BLOCKED', 'BLOCKED', 'READY']);
  assert.equal(gate.batchReady, false);

  // PROTECT (cross-channel): the same obligation presented by API,
  // worker retry and manual resend gets exactly one ALLOW.
  const client = new sdk.PraesidiumClient();
  const obligation = { tenantId, applicationId: 'payouts',
    businessReference: 'seller-1048-june', payer: PAYER,
    beneficiary: SELLER, asset: `USDC:${ISSUER}`, amount: '250.00',
    memo: 'june' };
  const api = await client.evaluateAttempt(obligation,
    { channel: 'api' });
  const worker = await client.evaluateAttempt(obligation,
    { channel: 'worker-retry' });
  const manual = await client.evaluateAttempt(
    { ...obligation, amount: '500.00' }, { channel: 'manual-resend' });
  assert.equal(api.decision, 'ALLOW');
  assert.equal(worker.decision, 'DUPLICATE');
  assert.equal(manual.decision, 'CONFLICT');

  // RECOVER: response lost after submission -> UNKNOWN held, retry
  // blocked, exception queued for a human; approval cannot settle.
  const sub = await client.recordSubmission(api.intentId,
    { claimId: api.claimId, uncertain: true, channel: 'api' });
  assert.equal(sub.ok, true);
  const retry = await client.evaluateAttempt(obligation,
    { channel: 'worker-retry' });
  assert.equal(retry.decision, 'UNKNOWN');
  const queue = new sdk.ExceptionQueue({ tenantId,
    authorizedOperators: ['ops-lead'] });
  const queued = queue.enqueue({ obligationId: 'seller-1048-june',
    kind: 'UNKNOWN', reason: 'submission response lost' });
  assert.equal(queued.ok, true);
  const decided = queue.decide({ exceptionId: queued.exception.id,
    operatorId: 'ops-lead', decision: 'REQUEST_EVIDENCE' });
  assert.equal(decided.ok, true);
  assert.equal(decided.settlementFabricated, false);

  // VERIFY: ledger evidence (caller-asserted here, labelled
  // RECEIPT_BOUND) settles exactly once; reconciliation matches the
  // batch; the audit export seals and verifies; passport exports.
  const verified = await client.verifySettlement(api.intentId,
    { found: true, complete: true, operationMatches: true,
      hash: HASH, ledger: 6483203, successful: true });
  assert.equal(verified.status, 'VERIFIED');
  assert.equal(verified.settlementProven, false);
  const reconciliation = sdk.reconcileBatch(
    [{ obligationId: 'seller-1048-june', sender: PAYER,
        destination: SELLER, asset: `USDC:${ISSUER}`,
        amount: '250.00', memo: 'june' }],
    [{ hash: HASH, ledger: 6483203, successful: true, sender: PAYER,
        destination: SELLER, asset: `USDC:${ISSUER}`,
        amount: '250.0000000', memo: 'june' }]);
  assert.equal(reconciliation.rows[0].status, 'MATCHED');
  const pkg = sdk.exportAuditEvidence({ reconciliation,
    exceptions: queue.history,
    labels: { data: 'SIMULATION', pilot: 0 } });
  assert.equal(sdk.verifyAuditEvidence(pkg).ok, true);
  const passport = await client.exportPassport(api.intentId);
  assert.ok(passport);
  const record = await client.getAssuranceRecord(api.intentId);
  assert.equal(sdk.verifyDecisionChain(record.receipts).ok, true);
});

test('SDP baseline: public adapter, async store, one ALLOW, '
  + 'DUPLICATE, CONFLICT, status is not proof', async () => {
  assert.equal(typeof sdk.createSdpReferenceAdapter, 'function');
  assert.equal(typeof sdk.mapSdpPaymentToObligation, 'function');
  // Promise-returning store wrapper: the production PostgreSQL
  // shape. The adapter must not read .ok off a Promise.
  const inner = new sdk.MemoryObligationStore();
  const asyncStore = new Proxy(inner, {
    get: (t, p) => {
      const v = t[p];
      return typeof v === 'function'
        ? async (...a) => v.apply(t, a) : v;
    },
  });
  const client = await sdk.PraesidiumClient.create(
    { store: asyncStore });
  const adapter = sdk.createSdpReferenceAdapter(client);
  const payment = { id: 'sdp-p1',
    external_payment_id: 'seller-1048-june', amount: '250',
    status: 'READY', sender_address: PAYER,
    asset: { code: 'USDC', issuer: ISSUER },
    receiver_wallet: { stellar_address: SELLER, stellar_memo: 'june' } };
  const first = await adapter.protectDisbursement(payment,
    { tenantId: 'sdp-tenant', channel: 'sdp' });
  assert.equal(first.decision, 'ALLOW');
  assert.ok(first.authorization.claimId);
  const retry = await adapter.protectDisbursement(payment,
    { tenantId: 'sdp-tenant', channel: 'worker-retry' });
  assert.equal(retry.decision, 'DUPLICATE');
  const changed = await adapter.protectDisbursement(
    { ...payment, amount: '500' },
    { tenantId: 'sdp-tenant', channel: 'manual-resend' });
  assert.equal(changed.decision, 'CONFLICT');
  assert.equal(adapter.observeOutcome(
    { ...payment, status: 'SUCCESS' }).status, 'UNVERIFIED');
  const mapped = sdk.mapSdpPaymentToObligation(payment,
    { tenantId: 'sdp-tenant' });
  assert.equal(mapped.asset, `USDC:${ISSUER}`);
  assert.equal(mapped.businessReference, 'seller-1048-june');
});

test('REST idempotency race: same key, different payload -> one '
  + 'reserve + 409; same payload -> one reservation replayed',
  async () => {
  const handle = createRestHandler({});
  const mk = (amount, k) => ({ plan: { memo: 'm', idempotencyKey: k,
    steps: [{ step: 1, action: 'sender_reissues_payments',
      signer: PAYER, sequenceUsed: '100',
      payments: [{ destination: SELLER, asset: 'XLM', amount,
        memo: 'm', sender: PAYER, idempotencyKey: k }] }] },
    reservedBy: 'race-test' });
  const [a, b] = await Promise.all([
    handle({ method: 'POST', path: '/v1/reserve',
      headers: { 'idempotency-key': 'race-1' }, body: mk('1', 'k1') }),
    handle({ method: 'POST', path: '/v1/reserve',
      headers: { 'idempotency-key': 'race-1' }, body: mk('2', 'k2') }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal((a.status === 409 ? a : b).body.code,
    'IDEMPOTENCY_CONFLICT');
  const [c, d] = await Promise.all([
    handle({ method: 'POST', path: '/v1/reserve',
      headers: { 'idempotency-key': 'race-2' }, body: mk('3', 'k3') }),
    handle({ method: 'POST', path: '/v1/reserve',
      headers: { 'idempotency-key': 'race-2' }, body: mk('3', 'k3') }),
  ]);
  assert.equal(c.status, 200);
  assert.equal(d.status, 200);
  assert.deepEqual(c.body.reservationIds, d.body.reservationIds);
});

test('reconciler: string flag / NaN amount / 1-stroop diff never '
  + 'settle; exact stroops settle', () => {
  const exp = [{ destination: SELLER, asset: 'XLM', amount: '1' }];
  const row = over => reconcile(exp,
    [{ destination: SELLER, asset: 'XLM', amount: '1', hash: HASH,
      ...over }]).rows[0].status;
  assert.equal(row({ successful: 'false' }), 'missing');
  assert.equal(row({ successful: 'true' }), 'missing');
  assert.equal(row({}), 'missing');
  assert.equal(row({ successful: false }), 'failed');
  assert.equal(row({ successful: true, amount: '1.00' }), 'settled');
  assert.equal(reconcile(
    [{ destination: SELLER, asset: 'XLM', amount: 'abc' }],
    [{ destination: SELLER, asset: 'XLM', amount: 'xyz',
      successful: true, hash: HASH }]).rows[0].status, 'missing');
  assert.equal(reconcile(
    [{ destination: SELLER, asset: 'XLM',
      amount: '100000000000.0000001' }],
    [{ destination: SELLER, asset: 'XLM',
      amount: '100000000000.0000002', successful: true, hash: HASH }])
    .rows[0].status, 'missing');
});

test('operator batch: amount reformat is still a duplicate intent; '
  + 'different issuer is not', () => {
  const row = over => ({ id: 'r1', destination: SELLER, amount: '1.0',
    asset: 'XLM', issuer: '', memo: 'june',
    idempotencyKey: 'k1', sender: PAYER, ...over });
  const dup = classifyOperatorBatch([row(),
    row({ id: 'r2', amount: '1.00', idempotencyKey: 'k2' })]);
  assert.equal(dup.rows[1].signable, false);
  assert.ok(dup.rows[1].findings
    .some(f => f.rule === 'DUPLICATE_INTENT'));
  const otherIssuer = classifyOperatorBatch([
    row({ asset: 'USDC', issuer: ISSUER }),
    row({ id: 'r2', asset: 'USDC', issuer: SELLER,
      idempotencyKey: 'k2' })],
    { evidenceByDestination: { [SELLER]:
      { exists: true, trustline: true, ledger: 1,
        fetchedAtMs: Date.now() } } });
  assert.ok(!otherIssuer.rows[1].findings
    .some(f => f.rule === 'DUPLICATE_INTENT'));
});

test('audit export: secret-shaped values redacted, CSV formula '
  + 'injection neutralised, seal still verifies', () => {
  const secret = 'S' + 'A'.repeat(55);
  const reconciliation = { rows: [{
    obligationId: '=HYPERLINK("https://evil.example","x")',
    status: 'MATCHED', destination: SELLER, asset: 'XLM',
    amount: '1', amountStroops: '10000000', hash: HASH, ledger: 1,
  }] };
  const pkg = sdk.exportAuditEvidence({ reconciliation,
    batch: { note: secret, authorization: 'Bearer abc123',
      signingKey: 'x', credential: 'y', memo: 'june' } });
  const sealed = JSON.stringify(pkg);
  assert.ok(!sealed.includes(secret));
  assert.ok(!sealed.includes('abc123'));
  assert.ok(pkg.csv.includes(`"'=HYPERLINK`));
  assert.equal(sdk.verifyAuditEvidence(pkg).ok, true);
});

test('shadow replay: proven-failed retry is legitimate, not a '
  + 'prevented duplicate; BOM accepted, duplicate header refused',
  () => {
    const rows = [
      { obligation_id: 'pay-1', channel: 'api', payer: PAYER,
        beneficiary: SELLER, amount: '10', asset: 'XLM',
        outcome: 'failed' },
      { obligation_id: 'pay-1', channel: 'worker-retry',
        payer: PAYER, beneficiary: SELLER, amount: '10',
        asset: 'XLM', outcome: 'settled' },
    ];
    const r = runShadowReplay(rows);
    assert.equal(r.before.executed, 1);
    assert.equal(r.before.executedValue, 10);
    assert.equal(r.before.failedAttempts, 1);
    assert.equal(r.before.duplicateExecutions, 0);
    assert.equal(r.delta.duplicateExecutionsPrevented, 0);
    assert.equal(r.after.allowed, 2);
    assert.equal(r.after.legitimateRetriesAllowed, 1);
    assert.equal(r.after.duplicatesBlocked, 0);
    const csv = '\uFEFFobligation_id,payer,beneficiary,amount\n'
      + `pay-1,${PAYER},${SELLER},10\n`;
    assert.equal(parseShadowReplayCsv(csv).length, 1);
    assert.throws(() => parseShadowReplayCsv(
      'obligation_id,amount,amount,payer,beneficiary\n'
      + `pay-1,10,10,${PAYER},${SELLER}\n`), /duplicate column/);
  });
