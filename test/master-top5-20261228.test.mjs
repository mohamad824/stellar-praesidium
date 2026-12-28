// Master top-5 audit regressions (28 Dec 2026): settlement replay,
// REST tenant isolation, applicationId namespace, fencing equality,
// mutable store returns, legacy memoType gate, tracker clock /
// Horizon fallback honesty, hostile-input verifiers, unanchored
// chain import, and bound MATCHED/SUCCESS/VERIFIED labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuplicateGuard, MemoryGuardStore }
  from '../src/engines/guard.mjs';
import { verifyBeforeSigning } from '../src/engines/planner.mjs';
import { SubmissionTracker }
  from '../src/engines/submission-state.mjs';
import { fetchLedgerEvidence } from '../src/engines/settlement.mjs';
import { fetchLedgerEvidenceWithFallback }
  from '../src/horizon-fallback.mjs';
import { createRestHandler } from '../src/rest.mjs';
import { PostgresGuardStore, AsyncDuplicateGuard }
  from '../src/stores/postgres-store.mjs';
import { PraesidiumClient, validateObligation,
  verifyEvidencePassport } from '../src/obligation.mjs';
import { CrossChannelIntentGuard }
  from '../src/cross-channel-intent.mjs';
import { FencingAuthority } from '../src/recovery-intelligence.mjs';
import { verifyAuditEvidence, reconcileBatch, buildEvidenceTimeline }
  from '../src/batch-assurance.mjs';
import { verifySignedCertificate } from '../src/operator-auth.mjs';
import { appendEntry, exportChain, importAndVerifyChain }
  from '../src/chain.mjs';
import { reconcileIndependent, normalizePaymentInstruction }
  from '../src/ecosystem.mjs';
import { PersistentRecoveryAutopilot }
  from '../src/persistent-recovery.mjs';

const S = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const D = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const HASH = 'a'.repeat(64);

test('1 settlement replay: tx predating reservation never settles', () => {
  const g = new DuplicateGuard(new MemoryGuardStore());
  const r = g.reserve({ sender: S, destination: D, asset: 'XLM',
    amount: '10', memo: 'm', idempotencyKey: 'k1' }, 'op',
    { binding: { network: 'testnet' } });
  const ev = over => ({ network: 'testnet', hash: HASH, ledger: 1,
    successful: true, sourceAccount: S, memo: 'm', memoType: 'text',
    fetchedAtMs: Date.now(), operationsComplete: true,
    operations: [{ type: 'payment', source: S, to: D,
      asset_type: 'native', amount: '10' }], ...over });
  const old = g.markSettledVerified(r.reservationId,
    ev({ createdAt: '2020-01-01T00:00:00Z' }));
  assert.equal(old.settled, false);
  assert.equal(old.outcome, 'evidence_predates_reservation');
  assert.equal(g.getReservation(r.reservationId).status, 'reserved');
  // Undated evidence cannot prove it did not predate the reservation.
  assert.equal(g.markSettledVerified(r.reservationId, ev({})).settled,
    false);
  // Fresh evidence settles.
  assert.equal(g.markSettledVerified(r.reservationId,
    ev({ createdAt: new Date().toISOString() })).settled, true);
});

test('1 obligation ledger settle: predating tx / wrong recorded hash refused', async () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation({ tenantId: 't',
    businessReference: 'r1', payer: S, beneficiary: D, asset: 'XLM',
    amount: '250' });
  const auth = c.authorizeAttempt(obligation.id, { channel: 'api' });
  c.recordSubmission(obligation.id,
    { claimId: auth.claimId, txHash: HASH, uncertain: true });
  const fetchFn = createdAt => async url => ({ ok: true, status: 200,
    json: async () => url.includes('/operations')
      ? { _embedded: { records: [{ type: 'payment',
          source_account: S, to: D, asset_type: 'native',
          amount: '250.0000000' }] }, _links: {} }
      : { hash: HASH, successful: true, ledger: 100,
          source_account: S, memo: '', memo_type: 'none',
          operation_count: 1, created_at: createdAt } });
  const old = await c.verifySettlementOnLedger(obligation.id, HASH,
    { fetchFn: fetchFn('2020-01-01T00:00:00Z') });
  assert.equal(old.status, 'UNVERIFIED');
  assert.equal(old.settlementProven, false);
  const wrong = await c.verifySettlementOnLedger(obligation.id,
    'b'.repeat(64), { fetchFn: fetchFn(new Date().toISOString()) });
  assert.equal(wrong.status, 'UNVERIFIED');
  assert.equal(wrong.outcome, 'EVIDENCE_HASH_MISMATCH');
});

test('2 REST tenant isolation: identical guard/store/file refused', () => {
  const shared = new DuplicateGuard(new MemoryGuardStore());
  assert.throws(() => createRestHandler({ tenants: {
    a: { apiKey: 'a-key-1', guard: shared },
    b: { apiKey: 'b-key-1', guard: shared } } }), /share one guard/);
  const store = new MemoryGuardStore();
  assert.throws(() => createRestHandler({ tenants: {
    a: { apiKey: 'a-key-1', guard: new DuplicateGuard(store) },
    b: { apiKey: 'b-key-1', guard: new DuplicateGuard(store) } } }),
    /share one guard store/);
  const file = join(mkdtempSync(join(tmpdir(), 'tenant-')), 'g.json');
  assert.throws(() => createRestHandler({ tenants: {
    a: { apiKey: 'a-key-1', guard: new DuplicateGuard(file) },
    b: { apiKey: 'b-key-1', guard: new DuplicateGuard(file) } } }),
    /share one guard file/);
  // Distinct PG stores over one client are namespaced per tenant.
  const fakeClient = { query: async () => ({ rows: [] }) };
  const ga = new AsyncDuplicateGuard(new PostgresGuardStore(fakeClient));
  const gb = new AsyncDuplicateGuard(new PostgresGuardStore(fakeClient));
  createRestHandler({ tenants: {
    a: { apiKey: 'a-key-1', guard: ga },
    b: { apiKey: 'b-key-1', guard: gb } } });
  assert.equal(ga.tenantId, 'a');
  assert.equal(gb.tenantId, 'b');
  // A guard preset to another tenant is refused.
  const gc = new AsyncDuplicateGuard(
    new PostgresGuardStore(fakeClient, { tenantId: 'other' }));
  assert.throws(() => createRestHandler({ tenants: {
    a: { apiKey: 'a-key-1', guard: gc } } }), /namespaced/);
});

test('3 applicationId enforced explicitly, intentId unchanged', () => {
  const c = new PraesidiumClient();
  const base = { tenantId: 't', businessReference: 'r1', payer: S,
    beneficiary: D, asset: 'XLM', amount: '1' };
  const a = c.createObligation({ ...base, applicationId: 'app-a' });
  assert.equal(a.ok, true);
  const again = c.createObligation({ ...base, applicationId: 'app-a' });
  assert.equal(again.ok, true);
  assert.equal(again.idempotent, true);
  const other = c.createObligation({ ...base, applicationId: 'app-b' });
  assert.equal(other.ok, false);
  assert.equal(other.code, 'OBLIGATION_CONFLICT');
  const ev = c.evaluateAttempt({ ...base, applicationId: 'app-b' });
  assert.equal(ev.decision, 'CONFLICT');
  assert.ok(ev.conflictFields.includes('applicationId'));
});

test('4 fenced node cannot adopt/write at its fencing token', () => {
  const f = new FencingAuthority();
  f.issue('n1');
  const token = f.fence('n1');
  assert.equal(f.isFenced('n1', token), true);
  assert.equal(f.adoptHolder('n1', token).ok, false);
  assert.equal(f.validateWrite({ nodeId: 'n1', token }).ok, false);
  // A different node may still adopt at the fencing epoch.
  assert.equal(f.adoptHolder('n2', token).ok, true);
  assert.equal(f.validateWrite({ nodeId: 'n2', token }).ok, true);
});

test('5 store returns are deep clones, never mutable references', () => {
  const g = new DuplicateGuard(new MemoryGuardStore());
  const p = { sender: S, destination: D, asset: 'XLM', amount: '1',
    memo: '', idempotencyKey: 'k' };
  const r = g.reserve(p);
  const chk = g.check(p);
  chk.existing.status = 'settled';
  chk.existing.payout.amount = '999';
  const rec = g.getReservation(r.reservationId);
  rec.payout.amount = '888';
  assert.equal(g.getReservation(r.reservationId).status, 'reserved');
  assert.equal(g.getReservation(r.reservationId).payout.amount, '1');

  const cg = new CrossChannelIntentGuard();
  const inp = { tenantId: 't', obligationId: 'o', sender: S,
    destination: D, asset: 'XLM', amount: '1', network: 'testnet' };
  const ev = cg.evaluate(inp);
  const got = cg.get(ev.intentId);
  got.state = 'SETTLED';
  got.canonical.amountStroops = '1';
  ev.receipt.decision = 'ALLOW';
  assert.equal(cg.get(ev.intentId).state, 'CLAIMED');
  assert.equal(cg.evaluate(inp).decision, 'DUPLICATE');
  assert.equal(cg.verifyChain().ok, true);

  const c = new PraesidiumClient();
  const m = c.createObligation({ tenantId: 't', businessReference: 'x',
    payer: S, beneficiary: D, asset: 'XLM', amount: '1' });
  const record = c.getAssuranceRecord(m.obligation.id);
  record.obligation.amountStroops = '1';
  record.obligation.status = 'CONFIRMED';
  const fresh = c.getAssuranceRecord(m.obligation.id);
  assert.equal(fresh.obligation.amountStroops, '10000000');
  assert.equal(fresh.obligation.status, 'CREATED');
});

test('6 gate compares normalized memoType (legacy records)', () => {
  const planWith = memoType => ({
    networkPassphrase: 'Test SDF Network ; September 2015', sender: S,
    steps: [{ step: 1, action: 'sender_reissues_payments', signer: S,
      xdr: null, payments: [{ sender: S, destination: D, asset: 'XLM',
        amount: '1', memo: '123', memoType, idempotencyKey: 'km' }] }] });
  // Stored id memo vs text-memo plan: same printed value, different
  // memo — must not bind.
  const g = new DuplicateGuard(new MemoryGuardStore());
  const r = g.reserve({ sender: S, destination: D, asset: 'XLM',
    amount: '1', memo: '123', memoType: 'id', idempotencyKey: 'km' });
  assert.equal(verifyBeforeSigning(planWith('text'),
    { guard: g, reservationIds: [r.reservationId] })
    .reservations.bound, false);
  assert.equal(verifyBeforeSigning(planWith('id'),
    { guard: g, reservationIds: [r.reservationId] })
    .reservations.bound, true);
  // Legacy record (memoType stripped): derived type is text, so an
  // id-memo plan fails closed instead of matching on value alone.
  const g2 = new DuplicateGuard(new MemoryGuardStore());
  const r2 = g2.reserve({ sender: S, destination: D, asset: 'XLM',
    amount: '1', memo: '123', memoType: 'id', idempotencyKey: 'km' });
  for (const e of Object.values(g2.store.state)) e.payout.memoType = null;
  assert.equal(verifyBeforeSigning(planWith('id'),
    { guard: g2, reservationIds: [r2.reservationId] })
    .reservations.bound, false);
});

test('7 tracker future now cannot manufacture FAILED', () => {
  const t = new SubmissionTracker({ payout: { sender: S,
    destination: D, asset: 'XLM', amount: '1' } });
  t.markSubmitted({ hash: HASH,
    maxTime: Math.floor(Date.now() / 1000) + 3600 });
  const r = t.fail({ lookup: 'not_found',
    now: new Date(Date.now() + 86400000) });
  assert.equal(r.ok, false);
  assert.equal(t.state, 'SUBMITTED');
  assert.equal(t.safeToPlanRecovery, false);
});

test('7 fallback mixed 404+timeout is UNKNOWN; JSON null never throws', async () => {
  let call = 0;
  const fetchFn = async () => {
    call++;
    if (call === 1) return { ok: false, status: 404,
      json: async () => ({}) };
    const e = new Error('timeout'); e.name = 'TimeoutError'; throw e;
  };
  const mixed = await fetchLedgerEvidenceWithFallback(HASH, {
    network: 'testnet', fetchFn, timeoutMs: 1000,
    sources: [{ name: 's1', baseUrl: 'https://h1.example', operator: 'x' },
      { name: 's2', baseUrl: 'https://h2.example', operator: 'y' }] });
  assert.equal(mixed.ok, false);
  assert.equal(mixed.outcome, 'horizon_unavailable');
  const nullJson = await fetchLedgerEvidence(HASH, { network: 'testnet',
    fetchFn: async () => ({ ok: true, status: 200,
      json: async () => null }) });
  assert.equal(nullJson.ok, false);
  assert.equal(nullJson.outcome, 'malformed_evidence');
});

test('8 verifiers return INVALID on hostile input, never throw', () => {
  assert.equal(validateObligation(
    { schema: 'praesidium/payment-obligation/v1',
      amendments: [{ x: 1n }] }).ok, false);
  assert.equal(validateObligation(null, null).ok, false);
  assert.equal(verifyEvidencePassport(
    { format: 'praesidium/evidence-passport/v1', obligation: {},
      receipts: [], x: 1n }).ok, false);
  assert.equal(verifyAuditEvidence(
    { format: 'praesidium/audit-export/v2',
      auditHash: 'a'.repeat(64), x: 1n }).ok, false);
  assert.equal(verifySignedCertificate(
    { signature: {}, digest: 'x', x: 1n }).result, 'INVALID');
  const circular = { format: 'praesidium/audit-export/v2',
    auditHash: 'a'.repeat(64) };
  circular.self = circular;
  assert.equal(verifyAuditEvidence(circular).ok, false);
});

test('9 truncated chain with edited head is UNANCHORED, not ok', () => {
  let c = [];
  c = appendEntry(c, { type: 'a', payload: { n: 1 }, atMs: 1000 });
  c = appendEntry(c, { type: 'b', payload: { n: 2 }, atMs: 2000 });
  const doc = JSON.parse(exportChain(c));
  doc.chain = doc.chain.slice(0, 1);
  doc.length = 1;
  doc.head = doc.chain[0].hash;
  const v = importAndVerifyChain(JSON.stringify(doc), { nowMs: 3000 });
  assert.equal(v.ok, false);
  assert.equal(v.status, 'UNANCHORED');
  assert.equal(v.anchored, false);
  // With the true external head, truncation is detected; the full
  // chain anchored to its real head verifies.
  assert.equal(importAndVerifyChain(JSON.stringify(doc),
    { nowMs: 3000, expectedHead: c[1].hash }).ok, false);
  const anchored = importAndVerifyChain(exportChain(c),
    { nowMs: 3000, expectedHead: c[1].hash });
  assert.equal(anchored.ok, true);
  assert.equal(anchored.status, 'ANCHORED');
});

test('10 MATCHED/SUCCESS/VERIFIED require bound hash+ledger+network+terms', async () => {
  const exp = [{ obligationId: 'p', sender: S, destination: D,
    asset: 'XLM', amount: '1', memo: '', network: 'testnet' }];
  const row = over => ({ sender: S, destination: D, asset: 'XLM',
    amount: '1', memo: '', successful: true, ...over });
  assert.equal(reconcileBatch(exp, [row({})]).rows[0].status,
    'UNRESOLVED');
  assert.equal(reconcileBatch(exp, [row({ hash: HASH, ledger: 9,
    network: 'public' })]).rows[0].status, 'UNRESOLVED');
  assert.equal(reconcileBatch(exp, [row({ hash: HASH, ledger: 9,
    network: 'testnet' })]).rows[0].status, 'MATCHED');

  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1, txHash: 'b'.repeat(64) }],
    ledgerEvidence: [{ successful: true, hash: HASH, ledger: 9 }] })
    .status, 'UNKNOWN');
  assert.equal(buildEvidenceTimeline({ obligationId: 'x',
    attempts: [{ atMs: 1, txHash: HASH }],
    ledgerEvidence: [{ successful: true, hash: HASH, ledger: 9 }] })
    .status, 'SUCCESS');

  const ins = normalizePaymentInstruction({ externalId: 'e1',
    sender: S, destination: D, asset: 'XLM', amount: '1',
    network: 'testnet', memo: 'm' });
  assert.equal(reconcileIndependent([ins],
    [{ paymentIdentity: ins.paymentIdentity, successful: true,
      destination: D, asset: 'XLM', amount: '1', network: 'public',
      sender: 'GX', memo: 'other' }]).rows[0].status,
    'UNRESOLVED_UNKNOWN');
  assert.equal(reconcileIndependent([ins],
    [{ paymentIdentity: ins.paymentIdentity, successful: true,
      destination: D, asset: 'XLM', amount: '1', network: 'testnet',
      sender: S, memo: 'm', txHash: HASH, ledger: 9 }]).rows[0].status,
    'SETTLED_VERIFIED');

  const file = join(mkdtempSync(join(tmpdir(), 'ap-')), 'a.json');
  const ap = new PersistentRecoveryAutopilot({ file,
    lookup: async () => ({ successful: true, hash: 'f'.repeat(64),
      ledger: 1, network: 'public' }) });
  ap.track('c', { hash: HASH, network: 'testnet' });
  assert.equal((await ap.reconcile('c')).state, 'UNKNOWN');
});
