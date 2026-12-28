// Master upgrade audit (Zul 28 Dec 2026): every defect below was
// reproduced against HEAD bec2bb8 before the fix. Security and
// correctness first; no feature added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as S from '@stellar/stellar-sdk';
import { PraesidiumClient, verifyEvidencePassport }
  from '../src/obligation.mjs';
import { SubmissionTracker }
  from '../src/engines/submission-state.mjs';
import { PersistentRecoveryAutopilot }
  from '../src/persistent-recovery.mjs';
import { DuplicateGuard } from '../src/engines/guard.mjs';
import { createRestHandler } from '../src/rest.mjs';
import { verifySettlementForIntent } from '../src/payment-intent.mjs';
import { fetchLedgerEvidence } from '../src/engines/settlement.mjs';
import { sealReceipt, verifyReceipt } from '../src/evidence-receipt.mjs';
import { RecoveryCase } from '../src/engines/recovery-verification.mjs';
import { diagnoseTx } from '../src/engines/root-cause.mjs';
import { recover } from '../src/praesidium.mjs';
import { reconcileBatch, buildEvidenceTimeline }
  from '../src/batch-assurance.mjs';
import { buildUnsigned } from '../src/engines/planner.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const HASH = 'b'.repeat(64);

test('VERIFY one ledger operation settles exactly one obligation', async () => {
  const fetchFn = async url => {
    const body = url.includes('/operations')
      ? { _embedded: { records: [{ type: 'payment',
          source_account: PAYER, to: SELLER, asset_type: 'native',
          amount: '250.0000000' }] }, _links: {} }
      : { hash: HASH, ledger: 100, successful: true,
          source_account: PAYER, memo: '', memo_type: 'none',
          operation_count: 1, created_at: new Date().toISOString() };
    return { ok: true, status: 200, json: async () => body };
  };
  const client = new PraesidiumClient();
  const verdicts = [];
  for (const ref of ['seller-1', 'seller-2']) {
    const made = client.createObligation({ tenantId: 'm',
      businessReference: ref, payer: PAYER, beneficiary: SELLER,
      asset: 'XLM', amount: '250' });
    const auth = client.authorizeAttempt(made.obligation.id);
    client.recordSubmission(made.obligation.id,
      { claimId: auth.claimId, txHash: HASH, uncertain: true });
    verdicts.push(await client.verifySettlementOnLedger(
      made.obligation.id, HASH, { fetchFn }));
  }
  assert.equal(verdicts[0].settlementAssurance, 'LEDGER_VERIFIED');
  assert.equal(verdicts[1].status, 'UNVERIFIED');
  assert.equal(verdicts[1].settlementProven, false);
});

test('PROTECT malformed stored obligation never authorizes', () => {
  const client = new PraesidiumClient();
  client.store.doc.obligations.bad1 = { id: 'bad1',
    payloadHash: 'f'.repeat(64), attemptRefs: [], settlementRefs: [],
    status: 'CREATED' };
  assert.equal(client.authorizeAttempt('bad1').decision, 'HOLD');
  assert.equal(client.store.create({ id: 'bad2' }).ok, false);
});

test('RECOVER tracker maxTime override cannot manufacture FAILED', () => {
  const tr = new SubmissionTracker({ payout: { sender: PAYER,
    destination: SELLER, asset: 'XLM', amount: '1', memo: '' } });
  tr.markSubmitted({ hash: 'a'.repeat(64),
    maxTime: Math.floor(Date.now() / 1000) + 86400 });
  const r = tr.fail({ lookup: 'not_found', maxTime: 1, now: new Date() });
  assert.equal(r.ok, false);
  assert.equal(tr.safeToPlanRecovery, false);
  const tr2 = new SubmissionTracker({});
  assert.equal(tr2.observe({ state: 'PENDING' }).ok, false);
  assert.equal(tr2.state, 'NOT_SUBMITTED');
});

test('RECOVER autopilot strict boolean evidence only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-auto-'));
  for (const [name, lookup] of [
    ['string-false', async () => ({ successful: 'false' })],
    ['missing', async () => ({})],
  ]) {
    const ap = new PersistentRecoveryAutopilot(
      { file: join(dir, `${name}.json`), lookup });
    ap.track('c1', { hash: 'c'.repeat(64) });
    const out = await ap.reconcile('c1');
    assert.equal(out.state, 'UNKNOWN', name);
    assert.equal(out.action, 'WAIT_NO_RETRY', name);
  }
});

test('PROTECT guard refuses secret material and persists no extras', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-guard-'));
  const file = join(dir, 'guard.json');
  const guard = new DuplicateGuard(file);
  const secret = 'S' + 'A'.repeat(55);
  const r = guard.reserve({ sender: PAYER, destination: SELLER,
    asset: 'XLM', amount: '1', idempotencyKey: 'k1',
    secretSeed: secret }, 'op');
  assert.equal(r.reserved, false);
  assert.match(r.detail, /secret key refused/);
  const ok = guard.reserve({ sender: PAYER, destination: SELLER,
    asset: 'XLM', amount: '1', idempotencyKey: 'k2',
    note: 'do-not-persist' }, 'op');
  assert.equal(ok.reserved, true);
  const stored = readFileSync(file, 'utf8');
  assert.equal(stored.includes('do-not-persist'), false);
  assert.equal(stored.includes(secret), false);
  assert.equal(existsSync(file), true);
});

test('VERIFY REST settlement is caller-asserted, fee cap is server-side', async () => {
  const handle = createRestHandler({ apiKey: 'k', env: {} });
  const headers = { authorization: 'Bearer k' };
  const res = await handle({ method: 'POST',
    path: '/v1/settlement/verify', headers, body: {
      payout: { sender: PAYER, destination: SELLER, asset: 'XLM',
        amount: '250', memo: '' },
      tx: { hash: 'e'.repeat(64), successful: true, ledger: 999 },
      operations: [{ type: 'payment', source_account: PAYER,
        to: SELLER, asset_type: 'native', amount: '250.0000000' }] } });
  assert.equal(res.body.proven, false);
  assert.equal(res.body.settlementProven, false);
  assert.equal(res.body.settlementAssurance, 'CALLER_ASSERTED');
  assert.equal(res.body.matchesSuppliedEvidence, true);
});

test('VERIFY forged intent never reaches VERIFIED', async () => {
  const forged = { intent: { intentId: 'x', sender: PAYER,
    destination: SELLER, assetCode: 'XLM', assetIssuer: null,
    amount: '250', network: 'testnet',
    expiresAt: new Date(Date.now() + 3600e3).toISOString(),
    idempotencyKey: 'k' }, signature: null };
  const r = await verifySettlementForIntent(forged, HASH, {
    fetchFn: async () => { throw new Error('must not be called'); } });
  assert.equal(r.state, 'INCONCLUSIVE');
});

test('RECOVER Horizon body hang hits the deadline', async () => {
  const hangFetch = async () => ({ ok: true, status: 200,
    json: () => new Promise(() => {}) });
  const r = await fetchLedgerEvidence('a'.repeat(64),
    { fetchFn: hangFetch, timeoutMs: 50 });
  assert.equal(r.ok, false);
  assert.equal(r.outcome, 'horizon_timeout');
});

test('VERIFY garbage receipt cannot verify', () => {
  const now = Date.now();
  const rec = sealReceipt({ paymentId: 'p1', sender: PAYER,
    destination: SELLER, asset: 'XLM', amount: '999999999999999999999',
    memo: '123', idempotencyKey: 'k', preflightVerdict: 'GO',
    finalGateResult: 'READY FOR HUMAN SIGNING', status: 'VERIFIED',
    transactionHash: 'not-a-hash', operationIndex: 0, ledger: 1,
    ledgerVerificationResult: 'proven', recoveryActions: [],
    reconciliationResult: 'ok', issuedAtMs: now,
    evidenceFetchedAtMs: now - 10 * 365 * 86400000,
    evidenceFreshnessMs: 20 * 365 * 86400000 });
  assert.equal(verifyReceipt(rec).ok, false);
});

test('RECOVER precondition evidence requires timestamps and fee headroom', () => {
  const rc = new RecoveryCase({ sender: PAYER, destination: SELLER,
    asset: 'XLM', amount: '10' }, 'success');
  rc.classifyRepair();
  const ev = { operatorAuthorized: true, authorizationId: 'a1',
    maxAgeMs: 60000,
    sender: { account: PAYER, exists: true, sequence: 1, ledger: 5,
      balances: [{ asset: 'XLM', balance: '10.0000000' }] },
    recipient: { account: SELLER, exists: true, sequence: 1,
      ledger: 5, balances: [{ asset: 'XLM', balance: '5' }] } };
  assert.equal(rc.verifyPreconditions(ev).ok, false);
  const stamped = structuredClone(ev);
  stamped.nowMs = 1000;
  stamped.sender.fetchedAtMs = 1000;
  stamped.recipient.fetchedAtMs = 1000;
  assert.equal(rc.verifyPreconditions(stamped).ok, false,
    'balance == amount leaves no fee headroom');
});

test('VERIFY malformed passport fails closed without throwing', () => {
  for (const p of [
    { format: 'praesidium/evidence-passport/v1', passportHash: 'x',
      redacted: true, obligation: null, receipts: [] },
    { format: 'praesidium/evidence-passport/v1', passportHash: 'x',
      receipts: {} },
  ]) assert.equal(verifyEvidencePassport(p).ok, false);
});

test('RECOVER absence proof requires timestamped scan evidence', () => {
  const client = new PraesidiumClient();
  const made = client.createObligation({ tenantId: 'm',
    businessReference: 'abs1', payer: PAYER, beneficiary: SELLER,
    asset: 'XLM', amount: '1' });
  const a1 = client.authorizeAttempt(made.obligation.id);
  client.recordSubmission(made.obligation.id,
    { claimId: a1.claimId, txHash: 'a'.repeat(64), uncertain: true });
  const res = client.resolveUnknown(made.obligation.id,
    { found: false, completeScan: true, sourcesAgree: true, checks: 2,
      validBeforeLedger: 1, scannedThroughLedger: 1 });
  assert.equal(res.retryAllowed, false);
  assert.notEqual(client.authorizeAttempt(made.obligation.id).decision,
    'ALLOW');
});

test('RECOVER diagnosis trusts result XDR over the Horizon flag', async () => {
  const payer = S.Keypair.random().publicKey();
  const seller = S.Keypair.random().publicKey();
  const tx = new S.TransactionBuilder(new S.Account(payer, '1'),
    { fee: '100', networkPassphrase: S.Networks.PUBLIC })
    .addOperation(S.Operation.payment(
      { destination: seller, asset: S.Asset.native(), amount: '1' }))
    .setTimeout(3600).build();
  const result = new S.xdr.TransactionResult({ feeCharged: 100n,
    ext: S.xdr.TransactionResultExt.v0(),
    result: S.xdr.TransactionResultResult.txFailed([
      S.xdr.OperationResult.opInner(
        S.xdr.OperationResultTr.payment(
          S.xdr.PaymentResult.paymentNoTrust()))]) });
  const record = { hash: 'a'.repeat(64), successful: true, ledger: 10,
    created_at: new Date().toISOString(), fee_charged: '100',
    envelope_xdr: tx.toEnvelope().toXDR('base64'),
    result_xdr: result.toXDR('base64') };
  assert.equal(diagnoseTx(record).verdict, 'inconsistent_evidence');
  const out = await recover(record.hash,
    { fetchRecord: async () => record });
  assert.equal(out.state, 'UNKNOWN');
  const failed = { ...record, successful: false };
  const planned = await recover(record.hash,
    { fetchRecord: async () => failed,
      fetchFn: async () => ({ ok: false, status: 404,
        json: async () => ({}) }) });
  assert.equal(planned.state, 'FAILED');
});

test('VERIFY empty-identity reconciliation never matches', () => {
  const r = reconcileBatch([{ obligationId: 'o1', amount: '1' }],
    [{ hash: 'b'.repeat(64), ledger: 1, successful: true,
      amount: '1' }]);
  assert.equal(r.rows[0].status, 'UNRESOLVED');
});

test('RECOVER timeline: failed attempt then successful retry is SUCCESS', () => {
  const t = buildEvidenceTimeline({ obligationId: 'o1',
    attempts: [{ atMs: 1, txHash: 'a'.repeat(64) },
      { atMs: 2, txHash: 'b'.repeat(64) }],
    ledgerEvidence: [
      { atMs: 1, hash: 'a'.repeat(64), ledger: 1, successful: false },
      { atMs: 2, hash: 'b'.repeat(64), ledger: 2, successful: true }] });
  assert.equal(t.status, 'SUCCESS');
  assert.equal(t.contradictory, false);
});

test('PROTECT envelope validity capped at the reservation lease', () => {
  const xdr = buildUnsigned({ source: PAYER, sequence: '1',
    operations: [S.Operation.payment({ destination: SELLER,
      asset: S.Asset.native(), amount: '1' })],
    networkPassphrase: S.Networks.PUBLIC });
  const tx = new S.Transaction(xdr, S.Networks.PUBLIC);
  const days = (Number(tx.timeBounds.maxTime) - Date.now() / 1000)
    / 86400;
  assert.ok(days <= 1.01, `maxTime horizon ${days}d`);
  assert.throws(() => buildUnsigned({ source: PAYER, sequence: '1',
    operations: [S.Operation.payment({ destination: SELLER,
      asset: S.Asset.native(), amount: '1' })],
    networkPassphrase: S.Networks.PUBLIC, timeoutSec: 7 * 86400 }));
});
