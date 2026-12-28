// Audit improvements (28 Dec 2026): real weaknesses found by a
// three-way audit (technical / UI / documentation), fixed by
// tightening behaviour already claimed — no new product surface.
// Technical P1s were double-pay / false-settlement paths:
// maxTime=0 classified FAILED, signing authorization outliving its
// reservation/envelope, claimable-balance gate+settlement broken,
// muxed destination ignored, guard check() writing outside the
// lock, ambiguous obligation identity minting two ALLOWs, and the
// recovery planner reissuing from the wrong source while dropping
// failed non-payment operations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifySubmission } from '../src/engines/submission-state.mjs';
import { assessRecovery } from '../src/cross-channel-intent.mjs';
import { createObligation } from '../src/obligation.mjs';
import { DuplicateGuard, reservePlan } from '../src/engines/guard.mjs';
import { validateLedgerEvidence } from '../src/engines/settlement-evidence.mjs';
import { recoveryPlan, verifyBeforeSigning } from '../src/engines/planner.mjs';
import { bindPlanXdr } from '../src/signing-gate.mjs';
import { checkJudgePathDoc, checkValidationPair }
  from '../scripts/docs-consistency.mjs';

const SRC = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const DST = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const OTHER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEGWF';
const MUX = 'MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFJJAM';
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('RECOVER maxTime=0 never expires: UNKNOWN, never safe-to-retry', () => {
  const v = classifySubmission({ submitted: true, lookup: 'not_found', maxTime: 0 });
  assert.equal(v.state, 'UNKNOWN');
  assert.notEqual(v.safeToRetry, true);
  const r = assessRecovery(
    { state: 'UNKNOWN', updatedAtMs: 0 },
    { found: false, completeScan: true, sourcesAgree: true, checks: 2,
      validBeforeLedger: 0, scannedThroughLedger: 0 });
  assert.notEqual(r.decision, 'SAFE_TO_RETRY');
});

test('PROTECT obligationId != businessReference is refused', () => {
  const base = { tenantId: 'market', sender: SRC, destination: DST,
    asset: 'XLM', amount: '10', network: 'testnet' };
  assert.equal(createObligation({ ...base, businessReference: 'REF-1',
    obligationId: 'A' }).ok, false);
  assert.equal(createObligation({ ...base, businessReference: 'REF-1',
    obligationId: 'REF-1' }).ok, true);
});

test('PROTECT guard check() is read-only outside transact', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-guard-'));
  const file = join(dir, 'guard.json');
  const g = new DuplicateGuard(file);
  const p = { sender: SRC, destination: DST, asset: 'XLM', amount: '5',
    memo: '', idempotencyKey: 'k1' };
  assert.equal(g.reserve(p, 'a', { ttlMs: 1 }).reserved, true);
  const before = readFileSync(file, 'utf8');
  // Expired by now; check() must not rewrite the file (lost-update
  // race against a concurrent process holding the lock).
  const until = Date.now() + 5; while (Date.now() < until);
  g.check(p);
  assert.equal(readFileSync(file, 'utf8'), before);
  // reserve() inside transact still releases expired and wins.
  assert.equal(g.reserve(p, 'b').reserved, true);
});

const evidence = (ops) => ({
  network: 'testnet', hash: 'a'.repeat(64), ledger: 100,
  successful: true, sourceAccount: SRC, memo: '', memoType: 'none',
  fetchedAtMs: 1000, operationsComplete: true, operations: ops });
const record = (destination) => ({ reservationId: 'r1', binding: {},
  payout: { sender: SRC, destination, asset: 'XLM', amount: '5', memo: '' } });

test('VERIFY muxed destination binds exactly, plain G does not absorb it', () => {
  const op = { type: 'payment', source: SRC, to: DST, to_muxed: MUX,
    asset_type: 'native', amount: '5.0000000' };
  assert.equal(validateLedgerEvidence(record(DST), evidence([op]),
    { nowMs: 1000 }).ok, false);
  assert.equal(validateLedgerEvidence(record(MUX), evidence([op]),
    { nowMs: 1000 }).ok, true);
});

test('VERIFY claimable-balance settlement + gate predicate shape', () => {
  const op = { type: 'create_claimable_balance', source: SRC,
    asset_type: 'native', amount: '5.0000000',
    claimants: [{ destination: DST,
      predicate: { type: 'claimPredicateUnconditional' } }] };
  assert.equal(validateLedgerEvidence(record(DST), evidence([op]),
    { nowMs: 1000 }).ok, true);
  const conditional = { ...op, claimants: [{ destination: DST,
    predicate: { type: 'claimPredicateBeforeAbsoluteTime', absBefore: '1' } }] };
  assert.equal(validateLedgerEvidence(record(DST), evidence([conditional]),
    { nowMs: 1000 }).ok, false);
  // Gate: a real planner claimable step binds (SDK predicate shape).
  const plan = recoveryPlan({ hash: 'h', memo: '', source: SRC, operations: [
    { index: 0, type: 'payment', class: 'op_no_destination',
      destination: DST, asset: 'XLM', amount: '5' }] },
    { sequences: { [SRC]: '100' } });
  const bound = bindPlanXdr(plan, {});
  assert.equal(bound.bound, true, JSON.stringify(bound.errors));
});

test('RECOVER planner reissues per operation source, non-payment to manual review', () => {
  const plan = recoveryPlan({ hash: 'h', memo: '', source: SRC, operations: [
    { index: 0, type: 'payment', class: 'success', source: OTHER,
      destination: DST, asset: 'XLM', amount: '5' },
    { index: 1, type: 'pathPaymentStrictReceive', class: 'op_no_trust',
      source: SRC, destination: DST, asset: 'XLM', amount: '5' }] },
    { sequences: { [SRC]: '100', [OTHER]: '200' } });
  const re = plan.steps.find(s => s.action === 'sender_reissues_payments');
  assert.equal(re.signer, OTHER);
  assert.ok(plan.steps.some(s => s.action === 'manual_review_required'
    && /pathPaymentStrictReceive/.test(s.blocked)));
});

test('PROTECT signing authorization capped by reservation expiry', () => {
  const guard = new DuplicateGuard(null);
  // A proven-failed payment (allowlisted reissue class); an
  // all-success diagnosis is settled and must never reissue.
  const plan = recoveryPlan({ hash: 'h', memo: '', source: SRC,
    successful: false, verdict: 'failed', flagConsistent: true,
    operations: [
    { index: 0, type: 'payment', class: 'op_underfunded', source: SRC,
      destination: DST, asset: 'XLM', amount: '5' }] },
    { sequences: { [SRC]: '100' } });
  const r = reservePlan(plan, guard, 'op', { ttlMs: 60_000 });
  assert.equal(r.reserved, true, JSON.stringify(r));
  const expiresAt = guard.getReservation(r.reservationIds[0]).expiresAt;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const states = {
    [SRC]: { exists: true, xlm: 1000, balances: { XLM: 1000 },
      trustlines: {}, subentryCount: 1 },
    [DST]: { exists: true, xlm: 100, balances: {},
      trustlines: {}, subentryCount: 1 },
  };
  const v = verifyBeforeSigning(plan, {
    currentSequences: { [SRC]: '100' }, guard,
    reservationIds: r.reservationIds, nowSeconds, states });
  assert.equal(v.ok, true, v.warning);
  assert.ok(v.authorization.expiresAtMs <= Date.parse(expiresAt),
    'authorization must not outlive the reservation');
});

test('DOCS judge-path gate rejects stale anchor and spliced hash', () => {
  const anchor = { sha: 'a'.repeat(40), subject: 'x (JS 1)' };
  const stale = '<!-- docs-consistency: v1\nstatus: current\ncommit: bbbbbbb\n-->\n';
  assert.ok(checkJudgePathDoc('QUICKSTART.md', stale,
    { anchor, resolves: () => true }).length > 0);
  const spliced = `<!-- docs-consistency: v1\nstatus: current\ncommit: ${'a'.repeat(7)}\n-->\nat commit \`${'c'.repeat(40)}\``;
  assert.ok(checkJudgePathDoc('docs/VALIDATION-REPORT.md', spliced,
    { anchor, resolves: () => false }).some(e => /does not resolve/.test(e)));
  const pair = checkValidationPair('no commit cited',
    JSON.stringify({ commit: 'd'.repeat(40),
      categories: { author: { jsSuiteExpectedPass: 1 } } }),
    { anchor, canonical: 1 });
  assert.ok(pair.length >= 2);
});

test('UI contrast, drawer focus, labels, skip link, keyboard tables', () => {
  const index = read('index.html');
  assert.ok(!/\.stage\{[^}]*opacity:\.55/.test(index),
    'inactive stage text must meet AA contrast');
  assert.match(index, /Explore guided demo \(Simulation\)/);
  const dash = read('dashboard.html');
  assert.match(dash, /mainEl\.inert/);
  assert.match(dash, /dialog\[open\]/);
  assert.match(dash, /catch \{ return true; \}/);
  assert.match(read('assets/praesidium.css'), /\.badge\{/);
  assert.match(read('evidence.html'), /href="dashboard\.html">Dashboard \+ simulator/);
  assert.match(read('verify.html'), /Nothing to export yet/);
  for (const f of ['judge.html', 'live.html', 'verify.html']) {
    const html = read(f);
    assert.ok(html.indexOf('</nav>') < html.indexOf('<main id="main">'),
      `${f} skip link must land after nav`);
  }
  const compare = read('compare.html');
  assert.equal((compare.match(/tablewrap" tabindex="0"/g) || []).length, 5);
});
