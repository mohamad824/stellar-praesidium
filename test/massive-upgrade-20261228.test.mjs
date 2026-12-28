// Massive upgrade 28 Dec 2026 (Zul): audit-found double-pay /
// false-settlement paths closed + judge P0 surfaces fixed.
// Every test here reproduces a defect found by the three-way
// audit before the fix; none weakens an existing gate.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '@stellar/stellar-sdk';
import { recoveryPlan, buildUnsigned }
  from '../src/engines/planner.mjs';
import { classifySubmission }
  from '../src/engines/submission-state.mjs';
import { simulatePlan } from '../src/engines/simulator.mjs';
import { inspectUnsignedXdr, bindPlanXdr }
  from '../src/signing-gate.mjs';
import { mapSdpPaymentToObligation } from '../src/obligation.mjs';
import { createEngineDemoSession }
  from '../assets/engine-demo.mjs';

const SRC = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const DST = 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const payOp = (over = {}) => ({ index: 0, type: 'payment', class: 'success',
  source: SRC, destination: DST, asset: 'XLM', amount: '5.0000000', ...over });

test('RECOVER settled diagnosis never produces a reissue plan', () => {
  for (const diag of [
    { hash: 'a'.repeat(64), source: SRC, memo: '', successful: true,
      verdict: 'settled', flagConsistent: true, operations: [payOp()] },
    { hash: 'b'.repeat(64), source: SRC, memo: '', successful: false,
      verdict: 'inconsistent_evidence', flagConsistent: false,
      operations: [payOp()] },
    // All-success ops with no proven sibling failure: already paid.
    { hash: 'c'.repeat(64), source: SRC, memo: '',
      operations: [payOp()] },
  ]) {
    const plan = recoveryPlan(diag, { sequences: { [SRC]: '100' } });
    assert.equal(plan.steps.some(s => s.xdr), false,
      'no signable XDR from a settled/unproven diagnosis');
    assert.equal(plan.steps.some(
      s => s.action === 'sender_reissues_payments'), false);
  }
});

test('RECOVER failed batch still reissues with recovery idempotency key', () => {
  const plan = recoveryPlan(
    { hash: 'd'.repeat(64), source: SRC, memo: '', successful: false,
      verdict: 'failed', flagConsistent: true,
      operations: [payOp(),
        payOp({ index: 1, class: 'op_no_trust', asset: 'USDC:' + DST })] },
    { sequences: { [SRC]: '100' } });
  const reissue = plan.steps.find(
    s => s.action === 'sender_reissues_payments');
  assert.ok(reissue?.xdr, 'healthy rolled-back payment reissued');
  assert.equal(reissue.payments[0].idempotencyKey,
    `recovery:${'d'.repeat(64)}:0`);
});

test('RECOVER memo type is bound end to end, never downgraded to text', () => {
  const xdr = buildUnsigned({ source: SRC, sequence: '100',
    memo: '12345', memoType: 'id',
    operations: [S.Operation.payment({ destination: DST,
      asset: S.Asset.native(), amount: '5' })] });
  const info = inspectUnsignedXdr(xdr);
  assert.equal(info.ok, true);
  assert.equal(info.memoType, 'id');
  assert.equal(info.memo, '12345');
  // A plan claiming text memo must not bind the id-memo envelope.
  const plan = { memo: '12345', memoType: 'text', steps: [{
    step: 1, action: 'sender_reissues_payments', signer: SRC,
    sequenceUsed: '100', xdr,
    payments: [{ destination: DST, asset: 'XLM', amount: '5',
      memo: '12345', memoType: 'text', sender: SRC }] }] };
  const bound = bindPlanXdr(plan, {});
  assert.equal(bound.bound, false);
  assert.match(JSON.stringify(bound.errors), /memo/);
  // SDP adapter preserves stellar_memo_type.
  const obligation = mapSdpPaymentToObligation({
    external_payment_id: 'p1', sender_address: SRC, amount: '5',
    asset: { code: 'XLM' },
    receiver_wallet: { stellar_address: DST,
      stellar_memo: '12345', stellar_memo_type: 'ID' },
  }, { tenantId: 't1' });
  assert.equal(obligation.memoType, 'id');
  assert.equal(obligation.memo, '12345');
});

test('RECOVER classifier: bare successful flag is not ledger evidence', () => {
  assert.equal(classifySubmission({ submitted: true,
    record: { successful: true } }).state, 'UNKNOWN');
  assert.equal(classifySubmission({ submitted: true,
    record: { successful: false } }).state, 'UNKNOWN');
  assert.equal(classifySubmission({ submitted: true,
    record: { successful: true, hash: 'e'.repeat(64), ledger: 10 } })
    .state, 'CONFIRMED');
  // Negative grace must not manufacture FAILED while envelope lives.
  const now = new Date();
  assert.equal(classifySubmission({ submitted: true,
    lookup: 'not_found', expiryGraceSec: -3600,
    maxTime: Math.floor(now.getTime() / 1000) + 1800, now }).state,
    'UNKNOWN');
});

test('PROTECT simulator + signing gate refuse unknown actions', () => {
  const sim = simulatePlan({ steps: [{ step: 1,
    action: 'totally_unknown_action', signer: SRC,
    payments: [{ destination: DST, asset: 'XLM', amount: '5' }] }] },
    { [SRC]: { exists: true, xlm: 100, balances: {}, trustlines: {} },
      [DST]: { exists: true, xlm: 100, balances: {}, trustlines: {} } });
  assert.equal(sim.safeToSign, false);
  assert.equal(sim.results[0].predicted, 'unknown_action');
  // Trustline step without why must verdict, not throw.
  const sim2 = simulatePlan({ steps: [{ step: 1,
    action: 'recipient_adds_trustline', signer: DST }] },
    { [DST]: { exists: true, xlm: 100, balances: {}, trustlines: {} } });
  assert.equal(sim2.results.length, 1);
});

test('judge demo: second reference does not make the chain INVALID', () => {
  const s = createEngineDemoSession();
  assert.equal(s.attemptForm({ recipient: DST, asset: 'XLM',
    amount: '5', reference: 'other-ref', memo: '' }).decision, 'ALLOW');
  assert.equal(s.attempt('api').decision, 'ALLOW');
  const v = s.verifyChain();
  assert.equal(v.ok, true);
  assert.equal(v.length, 2);
  assert.equal(s.receipts().length, 2);
  // Empty session: not verified, explicitly.
  assert.equal(createEngineDemoSession().verifyChain().ok, false);
});

test('judge surfaces: feedback in panel, topnav, honest try-it links', () => {
  const dash = read('dashboard.html');
  assert.match(dash, /id="engine-feedback"/);
  assert.match(dash, /No receipts yet/);
  assert.match(dash, /Press the channels yourself/);
  for (const page of ['judge.html', 'verify.html', 'live.html']) {
    const html = read(page);
    assert.match(html, /class="topnav"/, page);
    assert.match(html, /class="brand" href="index\.html"/, page);
    assert.doesNotMatch(html, /class="page-nav"/, page);
  }
  assert.match(read('judge.html'),
    /Explore guided demo \(Simulation\)/);
  assert.doesNotMatch(read('index.html'),
    /try-it panel inside it/);
  assert.match(read('verify.html'), /expect EXPIRED/);
  assert.match(read('assets/praesidium.css'),
    /main button:not\(\.theme-btn\):not\(\.btn\):not\(\.choice\):not\(\.alt\)/);
});
