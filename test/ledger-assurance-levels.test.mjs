// Regression (27 Dec 2026): caller-asserted evidence and offline
// passport checks must never read as independent ledger proof.
// RECEIPT_BOUND != LEDGER_VERIFIED; authenticity stays
// AUTHENTICITY_UNVERIFIED; settlementProven is true only after a
// Horizon lookup matches the obligation and the transition commits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PraesidiumClient, verifyEvidencePassport,
  verifyEvidencePassportOnLedger } from '../src/obligation.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const HASH = 'e'.repeat(64);
const LEDGER = 6465424;
const base = { tenantId: 'marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', payer: PAYER,
  beneficiary: SELLER, asset: 'XLM', amount: '250' };
const EVIDENCE = { found: true, complete: true,
  operationMatches: true, hash: HASH, ledger: LEDGER,
  successful: true };

function unknownClient() {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(base);
  const auth = c.authorizeAttempt(obligation.id, { channel: 'api' });
  c.recordSubmission(obligation.id,
    { claimId: auth.claimId, txHash: HASH, uncertain: true });
  return { c, id: obligation.id };
}
const horizonFetch = (over = {}, opOver = {}) => async url => ({
  ok: true, status: 200,
  json: async () => url.includes('/operations')
    ? { _embedded: { records: [{ type: 'payment',
        source_account: PAYER, to: SELLER, asset_type: 'native',
        amount: '250.0000000', ...opOver }] }, _links: {} }
    : { hash: HASH, successful: true, ledger: LEDGER,
        source_account: PAYER, memo: '', memo_type: 'none',
        operation_count: 1, ...over } });

test('caller-asserted verifySettlement is RECEIPT_BOUND only', () => {
  const { c, id } = unknownClient();
  const v = c.verifySettlement(id, EVIDENCE);
  assert.equal(v.status, 'VERIFIED');
  assert.equal(v.settlementAssurance, 'RECEIPT_BOUND');
  assert.equal(v.receiptBound, true);
  assert.equal(v.ledgerVerified, false);
  assert.equal(v.settlementProven, false);
  assert.equal(v.authenticity, 'AUTHENTICITY_UNVERIFIED');
  assert.equal(v.evidenceSource, 'CALLER_ASSERTED');
});

test('offline passport is RECEIPT_BOUND, never settlementProven', () => {
  const { c, id } = unknownClient();
  c.verifySettlement(id, EVIDENCE);
  const passport = c.exportPassport(id);
  assert.equal(passport.settlement.status, 'RECEIPT_BOUND');
  const v = verifyEvidencePassport(passport);
  assert.equal(v.ok, true);
  assert.equal(v.settlement, 'RECEIPT_BOUND');
  assert.equal(v.settlementAssurance, 'RECEIPT_BOUND');
  assert.equal(v.receiptBound, true);
  assert.equal(v.ledgerVerified, false);
  assert.equal(v.settlementProven, false);
  assert.equal(v.authenticity, 'AUTHENTICITY_UNVERIFIED');
});

test('Horizon lookup upgrades client + passport to LEDGER_VERIFIED',
  async () => {
    const { c, id } = unknownClient();
    const v = await c.verifySettlementOnLedger(id, HASH,
      { fetchFn: horizonFetch() });
    assert.equal(v.status, 'VERIFIED');
    assert.equal(v.settlementAssurance, 'LEDGER_VERIFIED');
    assert.equal(v.ledgerVerified, true);
    assert.equal(v.settlementProven, true);
    assert.equal(v.evidenceSource, 'HORIZON');
    assert.equal(v.authenticity, 'AUTHENTICITY_UNVERIFIED');
    const passport = c.exportPassport(id);
    const pv = await verifyEvidencePassportOnLedger(passport,
      { fetchFn: horizonFetch() });
    assert.equal(pv.settlementAssurance, 'LEDGER_VERIFIED');
    assert.equal(pv.settlementProven, true);
    assert.equal(pv.authenticity, 'AUTHENTICITY_UNVERIFIED');
  });

test('ledger mismatch / outage never LEDGER_VERIFIED', async () => {
  const a = unknownClient();
  const wrongAmount = await a.c.verifySettlementOnLedger(a.id, HASH,
    { fetchFn: horizonFetch({}, { amount: '500.0000000' }) });
  assert.equal(wrongAmount.status, 'UNVERIFIED');
  assert.equal(wrongAmount.settlementAssurance, 'NOT_VERIFIED');
  assert.equal(wrongAmount.settlementProven, false);
  // Obligation still UNKNOWN: unsafe retry stays blocked.
  assert.equal(a.c.authorizeAttempt(a.id,
    { channel: 'manual' }).decision, 'UNKNOWN');

  const b = unknownClient();
  const down = await b.c.verifySettlementOnLedger(b.id, HASH,
    { fetchFn: async () => ({ ok: false, status: 503,
        json: async () => ({}) }) });
  assert.equal(down.status, 'UNVERIFIED');
  assert.equal(down.settlementProven, false);
  assert.equal(b.c.getAssuranceRecord(b.id).obligation.status,
    'UNKNOWN');
});

test('passport ledger check: wrong ledger stays RECEIPT_BOUND',
  async () => {
    const { c, id } = unknownClient();
    c.verifySettlement(id, EVIDENCE);
    const passport = c.exportPassport(id);
    const pv = await verifyEvidencePassportOnLedger(passport,
      { fetchFn: horizonFetch({ ledger: LEDGER + 1 }) });
    assert.equal(pv.settlementAssurance, 'RECEIPT_BOUND');
    assert.equal(pv.settlementProven, false);
    const redacted = c.exportPassport(id, { redact: true });
    const rv = await verifyEvidencePassportOnLedger(redacted,
      { fetchFn: horizonFetch() });
    assert.equal(rv.settlementAssurance, 'RECEIPT_BOUND');
    assert.equal(rv.settlementProven, false);
  });
