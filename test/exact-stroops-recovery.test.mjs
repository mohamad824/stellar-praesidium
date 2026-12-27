// Exact-stroops monetary verification + recovery fail-closed pins.
// Number(amount) collapses 1-stroop differences near the int64
// ceiling (922337203685.4775807); every verification path must use
// BigInt stroops and refuse malformed/mismatched evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyLedgerEvidence } from '../scripts/demo-e2e-external.mjs';
import { assessRecovery, CrossChannelIntentGuard,
  MemoryIntentStore } from '../src/cross-channel-intent.mjs';
import { runPilotDataset } from '../src/internal/pilot-dataset.mjs';
import * as S from '@stellar/stellar-sdk';
const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));

const MAX = '922337203685.4775807';       // int64 stroop ceiling
const MAX_MINUS_1 = '922337203685.4775806';
const obl = (amount, asset = 'XLM') => ({ sender: 'GS', destination: 'GD',
  asset, amount, memo: 'm1' });
const tx = { successful: true, source_account: 'GS', memo: 'm1',
  ledger: 7001048, hash: 'a'.repeat(64) };
const op = (amount, extra = {}) => [{ type: 'payment', from: 'GS',
  to: 'GD', asset_type: 'native', amount, ...extra }];

test('ledger evidence: exact stroops at int64 ceiling, 1-stroop diff refused', () => {
  assert.equal(Number(MAX), Number(MAX_MINUS_1), 'float really collapses');
  assert.equal(verifyLedgerEvidence(tx, op(MAX), obl(MAX)).ok, true);
  assert.equal(verifyLedgerEvidence(tx, op(MAX_MINUS_1), obl(MAX)).ok, false);
  assert.equal(verifyLedgerEvidence(tx, op('0.0000001'), obl('0.0000002')).ok, false);
  assert.equal(verifyLedgerEvidence(tx, op('1.0000000'), obl('1')).ok, true);
});

test('ledger evidence: malformed / over-ceiling / zero amounts refused', () => {
  for (const bad of ['1e3', '1.00000001', '-1', '', 'abc', '0',
    '922337203685.4775808', '99999999999999999999'])
    assert.equal(verifyLedgerEvidence(tx, op(bad), obl('1')).ok, false, bad);
  assert.equal(verifyLedgerEvidence(tx, op('1'), obl('1e3')).ok, false);
});

test('ledger evidence: asset code+issuer and op source bound exactly', () => {
  const issued = obl('5', 'USDC:GISSUER');
  const good = op('5.0000000', { asset_type: 'credit_alphanum4',
    asset_code: 'USDC', asset_issuer: 'GISSUER' });
  assert.equal(verifyLedgerEvidence(tx, good, issued).ok, true);
  for (const bad of [
    op('5', { asset_type: 'credit_alphanum4', asset_code: 'USDC',
      asset_issuer: 'GOTHER' }),
    op('5', { asset_type: 'credit_alphanum4', asset_code: 'EURC',
      asset_issuer: 'GISSUER' }),
    op('5'), // native for an issued obligation
    op('5', { from: 'GOTHER' }),
  ]) assert.equal(verifyLedgerEvidence(tx, bad, issued).ok, false);
  assert.equal(verifyLedgerEvidence({ ...tx, ledger: 0 }, op('1'),
    obl('1')).ok, false);
  assert.equal(verifyLedgerEvidence({ ...tx, hash: 'xyz' }, op('1'),
    obl('1')).ok, false);
});

test('recovery: mismatched hash/intent/ledger and stale evidence stay UNKNOWN', () => {
  const rec = { state: 'UNKNOWN', intentId: 'i1', txHash: 'a'.repeat(64),
    ledger: null, updatedAtMs: 2000 };
  const good = { found: true, complete: true, operationMatches: true,
    successful: true, hash: 'a'.repeat(64), ledger: 7001048 };
  assert.equal(assessRecovery(rec, good).outcome, 'CONFIRMED_SUCCESS');
  assert.equal(assessRecovery(rec, { ...good, hash: 'b'.repeat(64) }).reasonCode,
    'EVIDENCE_HASH_MISMATCH');
  assert.equal(assessRecovery(rec, { ...good, intentId: 'i2' }).reasonCode,
    'EVIDENCE_INTENT_MISMATCH');
  assert.equal(assessRecovery({ ...rec, ledger: 1 }, good).reasonCode,
    'EVIDENCE_LEDGER_MISMATCH');
  assert.equal(assessRecovery(rec, { ...good, observedAtMs: 1000 }).reasonCode,
    'STALE_EVIDENCE');
  for (const ev of [{ ...good, hash: 'b'.repeat(64) },
    { ...good, observedAtMs: 1 }])
    assert.equal(assessRecovery(rec, ev).outcome, 'UNKNOWN');
});

test('recovery: confirmed failure needs explicit second decision before retry', () => {
  const g = new CrossChannelIntentGuard(new MemoryIntentStore());
  const base = { tenantId: 'm', obligationId: 'o1', sender: enc(41),
    destination: enc(42), asset: 'XLM', amount: '1', network: 'testnet',
    memo: 'm1' };
  const a = g.evaluate(base, { channel: 'api', nowMs: 1000 });
  g.transition(a.intentId, 'SUBMITTED',
    { claimId: a.claimId, txHash: 'a'.repeat(64), nowMs: 1001 });
  g.transition(a.intentId, 'UNKNOWN', { claimId: a.claimId, nowMs: 1002 });
  // Evidence for a DIFFERENT hash cannot fail-confirm this intent.
  const wrong = g.transition(a.intentId, 'RECOVER', { nowMs: 1003,
    evidence: { found: true, complete: true, operationMatches: true,
      successful: false, hash: 'b'.repeat(64), ledger: 7001048 } });
  assert.equal(wrong.state, 'UNKNOWN');
  const failed = g.transition(a.intentId, 'RECOVER', { nowMs: 1004,
    evidence: { found: true, complete: true, operationMatches: true,
      successful: false, hash: 'a'.repeat(64), ledger: 7001048 } });
  assert.equal(failed.state, 'FAILED_CONFIRMED');
  assert.equal(g.evaluate(base, { nowMs: 1005 }).decision, 'HOLD',
    'no auto-retry after proven failure');
});

test('pilot dataset: exposure sums exact at 7dp, terms key stroop-exact', () => {
  const row = amount => ({ obligation_id: 'o1', channel: 'api',
    payer: enc(41), beneficiary: enc(42),
    amount, asset: 'XLM', outcome: 'settled' });
  const r = runPilotDataset([row('0.0000001'), row('0.0000001'),
    row('0.0000002')]);
  // Third row differs by 1 stroop: conflict, not duplicate.
  assert.equal(r.before.duplicateExecutions, 1);
  assert.equal(r.before.conflictingExecutions, 1);
});
