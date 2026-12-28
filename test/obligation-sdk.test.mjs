import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createObligation, validateObligation, amendObligation,
  PraesidiumClient, createAssuranceEvent, AssuranceEventLog,
  verifyEvidencePassport, createSdpReferenceAdapter,
  runNecessityExperiment, recoveryDecision,
} from '../src/obligation.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const base = { tenantId: 'marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', payer: PAYER,
  beneficiary: SELLER, asset: 'XLM', amount: '250' };
const HASH = 'a'.repeat(64);

test('obligation identity is tenant+business reference, not tx hash', () => {
  const a = createObligation(base).obligation;
  const b = createObligation({ ...base, amount: '250.0000000' }).obligation;
  assert.equal(a.id, b.id);
  assert.equal(a.payloadHash, b.payloadHash);
  const otherTenant = createObligation(
    { ...base, tenantId: 'other' }).obligation;
  assert.notEqual(a.id, otherTenant.id);
  assert.equal(validateObligation(a).ok, true);
  assert.equal(validateObligation({ ...a, amountStroops: '1' }).ok, false);
});

test('material amendment needs authorization and history', () => {
  const o = createObligation(base).obligation;
  assert.equal(amendObligation(o, { amount: '500' }).code,
    'AMENDMENT_NOT_AUTHORIZED');
  const ok = amendObligation(o, { amount: '500' },
    { authorized: true, reason: 'seller correction' });
  assert.equal(ok.ok, true);
  assert.equal(ok.obligation.version, 2);
  assert.equal(ok.obligation.amendments[0].reason, 'seller correction');
});

test('SDK: one ALLOW across channels, DUPLICATE and CONFLICT after', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(base);
  assert.equal(c.createObligation(base).idempotent, true);
  assert.equal(c.createObligation({ ...base, amount: '500' }).code,
    'OBLIGATION_CONFLICT');
  assert.equal(c.authorizeAttempt(obligation.id,
    { channel: 'api' }).decision, 'ALLOW');
  assert.equal(c.authorizeAttempt(obligation.id,
    { channel: 'worker' }).decision, 'DUPLICATE');
  assert.equal(c.authorizeAttempt(obligation.id,
    { channel: 'manual' }).decision, 'DUPLICATE');
  assert.equal(c.getAssuranceRecord(obligation.id).receipts.length, 3);
});

test('UNKNOWN fails closed; only ledger evidence settles', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(base);
  const auth = c.authorizeAttempt(obligation.id, { channel: 'api' });
  c.recordSubmission(obligation.id,
    { claimId: auth.claimId, txHash: HASH, uncertain: true });
  assert.equal(c.authorizeAttempt(obligation.id,
    { channel: 'worker' }).decision, 'UNKNOWN');
  const weak = c.verifySettlement(obligation.id, { found: false });
  assert.equal(weak.status, 'UNVERIFIED');
  const strong = c.verifySettlement(obligation.id, {
    found: true, complete: true, operationMatches: true,
    hash: HASH, ledger: 6465424, successful: true,
    // Evidence closes after the obligation was created (dynamic,
    // never a fixed past date): predating evidence is rejected.
    createdAtMs: Date.now() });
  assert.equal(strong.status, 'VERIFIED');
  // The returned obligation is a snapshot; committed status is
  // read back from the store's assurance record.
  assert.equal(c.getAssuranceRecord(obligation.id).obligation.status,
    'CONFIRMED');
});

test('recovery decisions are explicit and never blind-retry', () => {
  const record = { state: 'UNKNOWN' };
  assert.equal(recoveryDecision(record, {}).decision,
    'WAIT_FOR_VERIFICATION');
  assert.equal(recoveryDecision(record,
    { contradictory: true }).decision, 'REQUIRES_OPERATOR_REVIEW');
  assert.equal(recoveryDecision(record, { found: false,
    completeScan: true, sourcesAgree: true, checks: 2,
    validBeforeLedger: 100, scannedThroughLedger: 100,
    observedAtMs: 1 }).decision,
    'SAFE_TO_RETRY');
});

test('evidence passport verifies, detects tamper, redacts', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(base);
  c.authorizeAttempt(obligation.id, { channel: 'api' });
  const passport = c.exportPassport(obligation.id);
  const v = verifyEvidencePassport(passport);
  assert.equal(v.ok, true);
  assert.equal(v.settlementProven, false);
  const tampered = structuredClone(passport);
  tampered.obligation.amountStroops = '1';
  assert.equal(verifyEvidencePassport(tampered).ok, false);
  const redacted = c.exportPassport(obligation.id, { redact: true });
  assert.match(redacted.obligation.beneficiary, /^sha256:/);
  assert.equal(verifyEvidencePassport(redacted).ok, true);
});

test('event envelope dedupes replay and out-of-order', () => {
  const log = new AssuranceEventLog();
  const e1 = createAssuranceEvent({ type: 'attempt.authorized',
    obligationId: 'x', tenantId: 't', correlationId: 'c1',
    sequence: 1 }).event;
  assert.equal(log.accept(e1).ok, true);
  assert.equal(log.accept(e1).code, 'EVENT_REPLAY');
  const e0 = createAssuranceEvent({ type: 'attempt.authorized',
    obligationId: 'x', tenantId: 't', correlationId: 'c2',
    sequence: 0 }).event;
  assert.equal(log.accept(e0).code, 'EVENT_REPLAY');
});

test('SDP reference adapter protects and never trusts status alone', async () => {
  const adapter = createSdpReferenceAdapter();
  const payment = { id: 'p1', external_payment_id: 'seller-1048-june',
    amount: '250', status: 'SUCCESS', sender_address: PAYER,
    asset: { code: 'XLM', issuer: null },
    receiver_wallet: { stellar_address: SELLER, stellar_memo: '' } };
  const r = await adapter.protectDisbursement(payment,
    { tenantId: 'marketplace' });
  assert.equal(r.authorization.decision, 'ALLOW');
  assert.equal(adapter.observeOutcome(payment).status, 'UNVERIFIED');
});

test('necessity experiment: fair baseline scope vs obligation scope', () => {
  const r = runNecessityExperiment();
  assert.equal(r.baseline.exactReplayBlocked, 1);
  assert.equal(r.baseline.duplicateObligationsAccepted, 4);
  assert.equal(r.praesidium.allow, 2);
  assert.equal(r.praesidium.duplicate, 4);
  assert.equal(r.praesidium.conflict, 1);
  assert.equal(r.praesidium.duplicateObligationsAccepted, 0);
});

test('expired obligation is held, never authorized', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(
    { ...base, expiresAtMs: Date.now() + 1000 });
  const r = c.authorizeAttempt(obligation.id,
    { nowMs: Date.now() + 2000 });
  assert.equal(r.decision, 'HOLD');
  assert.equal(r.code, 'OBLIGATION_EXPIRED');
});
