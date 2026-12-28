// Audit 28 Dec 2026 (big-impact sweep): muxed false-settlement,
// multi-operation double-pay, expiry grace, strict detector,
// file-store disappearance/stale lock, PG parity/brand, REST wedge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifySettlement } from '../src/engines/settlement.mjs';
import { reconcileBatch } from '../src/batch-assurance.mjs';
import { classifyTxStatus } from '../src/engines/detector.mjs';
import { classifySubmission } from '../src/engines/submission-state.mjs';
import { FileIntentStore } from '../src/file-intent-store.mjs';
import { FileObligationStore } from '../src/obligation-store.mjs';
import { AsyncDuplicateGuard } from '../src/stores/postgres-store.mjs';
import { capabilityOf } from '../src/capability.mjs';

const S = 'G' + 'S'.repeat(55), D = 'G' + 'D'.repeat(55);
const M = 'M' + 'M'.repeat(68);
const payout = { sender: S, destination: D, asset: 'XLM', amount: '10', memo: '' };
const tx = { successful: true, ledger: 100, hash: 'a'.repeat(64), source_account: S };

test('muxed destination does not settle a plain obligation (and vice versa)', () => {
  const muxedOp = [{ type: 'payment', to: D, to_muxed: M,
    asset_type: 'native', amount: '10.0000000', source_account: S }];
  assert.equal(verifySettlement(payout, tx, muxedOp).proven, false);
  assert.equal(verifySettlement({ ...payout, destination: M }, tx, muxedOp).proven, true);
  const muxedSender = [{ type: 'payment', to: D, asset_type: 'native',
    amount: '10.0000000', source_account: S, from_muxed: M }];
  assert.equal(verifySettlement(payout, tx, muxedSender).proven, false);
});

test('reconcile: two identical operations under one hash = DUPLICATED', () => {
  const exp = [{ obligationId: 'p1', sender: S, destination: D,
    asset: 'XLM', amount: '10', memo: '' }];
  const row = i => ({ sender: S, destination: D, asset: 'XLM',
    amount: '10', memo: '', hash: 'a'.repeat(64), ledger: 100,
    successful: true, operationIndex: i });
  assert.equal(reconcileBatch(exp, [row(0), row(1)]).rows[0].status,
    'DUPLICATED');
  // Same operation listed twice is duplicate evidence, not payment.
  assert.equal(reconcileBatch(exp, [row(0), row(0)]).rows[0].status,
    'MATCHED');
  // Issued asset coded XLM is not native XLM.
  const issued = { ...row(0), asset: undefined, asset_type: 'credit_alphanum4',
    asset_code: 'XLM', asset_issuer: D };
  assert.notEqual(reconcileBatch(exp, [issued]).rows[0].status, 'MATCHED');
  // Muxed ledger destination does not match plain obligation.
  const muxed = { ...row(0), to: D, to_muxed: M, destination: undefined };
  assert.notEqual(reconcileBatch(exp, [muxed]).rows[0].status, 'MATCHED');
});

test('detector: malformed record and wrong hash are UNKNOWN, never retry', () => {
  for (const record of [{}, { successful: 'false', ledger: 1 },
      { successful: true }, { successful: false, ledger: 0 }]) {
    const r = classifyTxStatus({ record });
    assert.equal(r.state, 'UNKNOWN'); assert.equal(r.safeToRetry, false);
  }
  const wrong = classifyTxStatus({ record: { successful: true, ledger: 1,
    hash: 'b'.repeat(64) }, expectedHash: 'a'.repeat(64) });
  assert.equal(wrong.state, 'UNKNOWN');
});

test('expiry: one 404 inside grace window is not FAILED/safe-to-retry', () => {
  const maxTime = 1_700_000_000;
  const justPast = new Date((maxTime + 5) * 1000);
  const r = classifyTxStatus({ record: null, maxTime, now: justPast });
  assert.notEqual(r.state, 'FAILED'); assert.equal(r.safeToRetry, false);
  const longPast = new Date((maxTime + 3600) * 1000);
  assert.equal(classifyTxStatus({ record: null, maxTime, now: longPast }).state,
    'FAILED');
  const sub = classifySubmission({ submitted: true, lookup: 'not_found',
    maxTime, now: justPast });
  assert.equal(sub.state, 'UNKNOWN'); assert.equal(sub.safeToRetry, false);
});

test('file stores fail closed when the file disappears; stale lock stolen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-audit-'));
  for (const [Cls, name] of [[FileIntentStore, 'intent.json'],
      [FileObligationStore, 'obligation.json']]) {
    const file = join(dir, name);
    const store = new Cls(file);
    store.receipts(); // creates nothing yet; seenFile false
    writeFileSync(file, name.startsWith('intent')
      ? JSON.stringify({ records: {}, chain: [] })
      : JSON.stringify({ obligations: {}, records: {}, chain: [] }));
    store.receipts(); // now seen
    unlinkSync(file);
    assert.throws(() => store.receipts(), /disappeared/);
    // Stale lock from a crashed process is stolen, not a wedge.
    writeFileSync(file, name.startsWith('intent')
      ? JSON.stringify({ records: {}, chain: [] })
      : JSON.stringify({ obligations: {}, records: {}, chain: [] }));
    const lock = `${file}.lock`;
    writeFileSync(lock, '99999 0');
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    const fresh = new Cls(file);
    assert.deepEqual(fresh.receipts(), []);
    if (name.startsWith('intent'))
      fresh.transact(() => null); // steals stale lock, completes
    else fresh.create({ obligationId: 'x', tenantId: 't' });
  }
});

test('AsyncDuplicateGuard over memory store earns no postgres brand', () => {
  const fake = { check: async () => ({}), listAll: async () => [] };
  const g = new AsyncDuplicateGuard(fake);
  const cap = capabilityOf(g);
  assert.notEqual(cap?.scope, 'postgres-shared');
});
