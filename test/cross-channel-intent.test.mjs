// Cross-Channel Payment Intent Protection — mandatory scenario suite
// (27 Dec 2026): same/different channel, concurrency, conflicts,
// restart recovery, timeout/UNKNOWN, ledger mismatch, receipt
// tampering, replay, database concurrency (PostgreSQL, CI-gated).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as S from '@stellar/stellar-sdk';
import { CrossChannelIntentGuard, MemoryIntentStore, FileIntentStore,
  canonicalPaymentIntent, assessRecovery, verifyDecisionChain,
  verifyDecisionReceipt } from '../src/cross-channel-intent.mjs';
import { runThreeChannelDemo } from '../scripts/demo-three-channels.mjs';

const execFileP = promisify(execFile);
const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const NOW = Date.UTC(2026, 11, 27);
const HASH = 'c7'.repeat(32);
const base = { tenantId: 'marketplace-1',
  obligationId: 'seller-1048-june-payout', sender: enc(41),
  destination: enc(42), asset: `USDC:${enc(43)}`, amount: '250',
  network: 'testnet', memo: 'seller-1048-june' };
const guard = () => new CrossChannelIntentGuard(new MemoryIntentStore());

test('canonical identity: channel/request excluded, amount in stroops', () => {
  const a = canonicalPaymentIntent(base);
  const b = canonicalPaymentIntent({ ...base, amount: '250.0000000',
    channel: 'other', requestId: 'req-9' });
  assert.equal(a.intentId, b.intentId);
  assert.equal(a.canonicalPayloadHash, b.canonicalPayloadHash);
  const recurring = canonicalPaymentIntent(
    { ...base, obligationId: 'seller-1048-july-payout' });
  assert.notEqual(a.intentId, recurring.intentId,
    'same amount+recipient next period is a different obligation');
});

test('same intent, same channel: ALLOW then DUPLICATE', () => {
  const g = guard();
  assert.equal(g.evaluate(base, { channel: 'api', nowMs: NOW }).decision,
    'ALLOW');
  const dup = g.evaluate(base, { channel: 'api', nowMs: NOW + 1 });
  assert.equal(dup.decision, 'DUPLICATE');
  assert.equal(dup.claimId, null);
});

test('same intent, different channels: one ALLOW only', () => {
  const g = guard();
  const rs = ['api', 'worker', 'recovery', 'manual-wallet']
    .map((channel, i) => g.evaluate(base, { channel, nowMs: NOW + i }));
  assert.equal(rs.filter(r => r.decision === 'ALLOW').length, 1);
  assert.equal(rs.filter(r => r.decision === 'DUPLICATE').length, 3);
});

test('concurrent duplicate requests: exactly one winner (32-way)', async () => {
  const g = guard();
  const rs = await Promise.all(Array.from({ length: 32 }, (_, i) =>
    Promise.resolve().then(() => g.evaluate(base,
      { channel: `ch-${i % 3}`, nowMs: NOW + i }))));
  assert.equal(rs.filter(r => r.decision === 'ALLOW').length, 1);
  assert.equal(g.verifyChain().ok, true);
});

for (const [name, mut, field] of [
  ['conflicting amount', { amount: '500' }, 'amountStroops'],
  ['conflicting recipient', { destination: enc(44) }, 'destination'],
  ['changed asset', { asset: 'XLM' }, 'asset'],
  ['changed issuer', { asset: `USDC:${enc(45)}` }, 'asset'],
  ['changed sender', { sender: enc(46) }, 'sender'],
  ['changed network', { network: 'public' }, 'network'],
]) test(`${name}: CONFLICT with named field`, () => {
  const g = guard();
  g.evaluate(base, { channel: 'api', nowMs: NOW });
  const r = g.evaluate({ ...base, ...mut },
    { channel: 'worker', nowMs: NOW + 1 });
  assert.equal(r.decision, 'CONFLICT');
  assert.ok(r.conflictFields.includes(field));
});

test('cancelled intent resubmitted: CONFLICT; cancel after submit refused', () => {
  const g = guard();
  const a = g.evaluate(base, { channel: 'api', nowMs: NOW });
  assert.equal(g.transition(a.intentId, 'CANCEL',
    { claimId: a.claimId, nowMs: NOW + 1 }).ok, true);
  assert.equal(g.evaluate(base, { channel: 'api', nowMs: NOW + 2 })
    .reasonCode, 'CANCELLED_INTENT_RESUBMITTED');
  const g2 = guard();
  const b = g2.evaluate(base, { channel: 'api', nowMs: NOW });
  g2.transition(b.intentId, 'SUBMITTED',
    { claimId: b.claimId, txHash: HASH, nowMs: NOW + 1 });
  assert.equal(g2.transition(b.intentId, 'CANCEL',
    { claimId: b.claimId, nowMs: NOW + 2 }).ok, false);
});

test('malformed intent: HOLD fail-closed, still receipted', () => {
  const g = guard();
  const r = g.evaluate({ ...base, obligationId: '' },
    { channel: 'api', nowMs: NOW });
  assert.equal(r.decision, 'HOLD');
  assert.equal(verifyDecisionReceipt(r.receipt).ok, true);
  assert.equal(g.evaluate({ ...base, amount: '250.00000001' },
    { nowMs: NOW }).decision, 'HOLD', 'sub-stroop amount refused');
});

test('timeout after submission: UNKNOWN forbids retry on every channel', () => {
  const g = guard();
  const a = g.evaluate(base, { channel: 'api', nowMs: NOW });
  g.transition(a.intentId, 'SUBMITTED',
    { claimId: a.claimId, txHash: HASH, nowMs: NOW + 1 });
  g.transition(a.intentId, 'UNKNOWN',
    { claimId: a.claimId, nowMs: NOW + 2 });
  for (const channel of ['api', 'worker', 'recovery'])
    assert.equal(g.evaluate(base, { channel, nowMs: NOW + 3 }).decision,
      'UNKNOWN');
});

test('UNKNOWN reconciliation: weak evidence never resolves, bound evidence settles', () => {
  const g = guard();
  const a = g.evaluate(base, { channel: 'api', nowMs: NOW });
  g.transition(a.intentId, 'UNKNOWN',
    { claimId: a.claimId, nowMs: NOW + 1 });
  assert.equal(g.transition(a.intentId, 'RECOVER',
    { nowMs: NOW + 2, evidence: { found: false, checks: 1 } }).state,
    'UNKNOWN');
  assert.equal(g.transition(a.intentId, 'RECOVER',
    { nowMs: NOW + 3, evidence: { found: true, complete: false,
      operationMatches: true, successful: true, hash: HASH,
      ledger: 7001048 } }).state, 'UNKNOWN',
    'incomplete evidence stays UNKNOWN');
  const done = g.transition(a.intentId, 'RECOVER',
    { nowMs: NOW + 4, evidence: { found: true, complete: true,
      operationMatches: true, successful: true, hash: HASH,
      ledger: 7001048, sourcesAgree: true } });
  assert.equal(done.state, 'SETTLED');
  assert.equal(g.evaluate(base, { nowMs: NOW + 5 }).reasonCode,
    'ALREADY_SETTLED');
});

test('ledger proof mismatch / contradiction: UNKNOWN, never settled', () => {
  const rec = { state: 'UNKNOWN' };
  assert.equal(assessRecovery(rec, { found: true, complete: true,
    operationMatches: false, successful: true, hash: HASH,
    ledger: 1 }).outcome, 'PENDING_RECONCILIATION');
  assert.equal(assessRecovery(rec, { found: true, complete: true,
    operationMatches: true, successful: true, hash: HASH, ledger: 1,
    sourcesAgree: false }).outcome, 'UNKNOWN');
  assert.equal(assessRecovery(rec, { contradictory: true }).outcome,
    'UNKNOWN');
});

test('proven failure: HOLD until recovery authorizes, then one retry claim', () => {
  const g = guard();
  const a = g.evaluate(base, { channel: 'api', nowMs: NOW });
  g.transition(a.intentId, 'UNKNOWN',
    { claimId: a.claimId, nowMs: NOW + 1 });
  const failed = g.transition(a.intentId, 'RECOVER',
    { nowMs: NOW + 2, evidence: { found: true, complete: true,
      operationMatches: true, successful: false, hash: HASH,
      ledger: 7001048 } });
  assert.equal(failed.state, 'FAILED_CONFIRMED');
  assert.equal(g.evaluate(base, { nowMs: NOW + 3 }).decision, 'HOLD',
    'proven failure alone does not auto-authorize retry');
  const auth = g.transition(a.intentId, 'RECOVER',
    { nowMs: NOW + 4, evidence: { found: true, complete: true,
      operationMatches: true, successful: false, hash: HASH,
      ledger: 7001048 } });
  assert.equal(auth.state, 'SAFE_TO_RETRY');
  const retry = g.evaluate(base, { channel: 'worker', nowMs: NOW + 5 });
  assert.equal(retry.decision, 'ALLOW');
  assert.equal(retry.generation, 2);
  assert.equal(g.evaluate(base, { nowMs: NOW + 6 }).decision,
    'DUPLICATE', 'retry generation is also claimed exactly once');
});

test('absence proven past validity window: SAFE_TO_RETRY; one check is not', () => {
  const rec = { state: 'UNKNOWN' };
  assert.equal(assessRecovery(rec, { found: false, completeScan: true,
    sourcesAgree: true, checks: 2, validBeforeLedger: 100,
    scannedThroughLedger: 100 }).outcome, 'SAFE_TO_RETRY');
  assert.equal(assessRecovery(rec, { found: false, completeScan: true,
    sourcesAgree: true, checks: 1, validBeforeLedger: 100,
    scannedThroughLedger: 200 }).outcome, 'UNKNOWN');
});

test('receipt tampering and replay: chain verification rejects both', () => {
  const g = guard();
  g.evaluate(base, { channel: 'api', nowMs: NOW });
  g.evaluate(base, { channel: 'worker', nowMs: NOW + 1 });
  const receipts = g.receipts();
  assert.equal(verifyDecisionChain(receipts).ok, true);
  const tampered = structuredClone(receipts);
  tampered[1].decision = 'ALLOW';
  assert.equal(verifyDecisionChain(tampered).ok, false);
  const replayed = [...receipts, receipts[1]];
  assert.equal(verifyDecisionChain(replayed).ok, false);
  const reordered = [receipts[1], receipts[0]];
  assert.equal(verifyDecisionChain(reordered).ok, false);
  for (const r of receipts) {
    assert.ok(r.intentId && r.canonicalPayloadHash && r.reasonCode
      && r.prevReceiptHash && r.receiptHash);
    assert.equal(JSON.stringify(r).includes('seller-1048-june-payout'),
      false, 'receipts carry hashes, not raw business payloads');
  }
});

test('restart recovery: file store survives restart, claim still held', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-intent-'));
  try {
    const file = join(dir, 'intents.json');
    const g1 = new CrossChannelIntentGuard(new FileIntentStore(file));
    const a = g1.evaluate(base, { channel: 'api', nowMs: NOW });
    assert.equal(a.decision, 'ALLOW');
    g1.transition(a.intentId, 'UNKNOWN',
      { claimId: a.claimId, nowMs: NOW + 1 });
    // Simulated restart: brand-new guard over the same file.
    const g2 = new CrossChannelIntentGuard(new FileIntentStore(file));
    assert.equal(g2.evaluate(base, { channel: 'worker', nowMs: NOW + 2 })
      .decision, 'UNKNOWN', 'UNKNOWN survives restart; retry forbidden');
    assert.equal(g2.verifyChain().ok, true);
    assert.equal(g2.capability.scope, 'single-host-file');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('cross-process claim race on one host: exactly one ALLOW', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-intent-race-'));
  try {
    const file = join(dir, 'intents.json');
    const child = `
      import { CrossChannelIntentGuard, FileIntentStore }
        from ${JSON.stringify(new URL('../src/cross-channel-intent.mjs',
          import.meta.url).href)};
      const g = new CrossChannelIntentGuard(
        new FileIntentStore(process.argv[1]));
      const r = g.evaluate(JSON.parse(process.argv[2]),
        { channel: process.argv[3], nowMs: ${NOW} });
      console.log(r.decision);`;
    const runs = await Promise.all(['api', 'worker', 'recovery', 'api2']
      .map(channel => execFileP(process.execPath,
        ['--input-type=module', '-e', child, file,
         JSON.stringify(base), channel])));
    const decisions = runs.map(r => r.stdout.trim());
    assert.equal(decisions.filter(d => d === 'ALLOW').length, 1,
      `decisions: ${decisions}`);
    assert.equal(decisions.filter(d => d === 'DUPLICATE').length, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('three-channel demo: one ALLOW, CONFLICT, UNKNOWN, settled, receipts', async () => {
  const r = await runThreeChannelDemo();
  assert.deepEqual(r.steps.map(s => s.result),
    ['ONE_ALLOW_TWO_DUPLICATE', 'CONFLICT', 'UNKNOWN_HELD',
     'STILL_UNKNOWN', 'SETTLED_EXACTLY_ONCE', 'RECEIPTS_VERIFIED']);
  assert.match(r.label, /LOCAL SIMULATION/);
});

test('database concurrency: PostgreSQL shared store (CI-gated)', async (t) => {
  const url = process.env.AEGIS_PG_URL;
  if (!url) {
    if (process.env.AEGIS_PG_REQUIRE === '1')
      throw new Error('AEGIS_PG_REQUIRE=1 but AEGIS_PG_URL unset');
    t.skip('AEGIS_PG_URL unset (CI runs it against postgres:17)');
    return;
  }
  const pg = (await import('pg')).default;
  const { PostgresIntentStore } =
    await import('../src/stores/postgres-intent.mjs');
  const pool = new pg.Pool({ connectionString: url });
  try {
    const store = new PostgresIntentStore(pool);
    await store.init();
    await pool.query('DELETE FROM praesidium_decision_receipts');
    await pool.query('DELETE FROM praesidium_intents');
    const rs = await Promise.all(Array.from({ length: 16 }, (_, i) =>
      store.evaluate(base, { channel: `ch-${i % 3}`, nowMs: NOW + i })));
    assert.equal(rs.filter(r => r.decision === 'ALLOW').length, 1);
    assert.equal(rs.filter(r => r.decision === 'DUPLICATE').length, 15);
    const conflict = await store.evaluate({ ...base, amount: '500' },
      { channel: 'api', nowMs: NOW + 20 });
    assert.equal(conflict.decision, 'CONFLICT');
    assert.equal((await store.verifyChain()).ok, true);
    assert.equal(store.capability?.scope ?? 'postgres-shared',
      'postgres-shared');
  } finally { await pool.end(); }
});
