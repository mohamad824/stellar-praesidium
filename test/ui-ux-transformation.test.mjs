import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runJudgeDemo, JUDGE_DEMO_STATUSES, CANONICAL_PAYMENT, JUDGE_DEMO_STATUS_LABELS } from '../assets/payment-demo.mjs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const dash = read('dashboard.html'); const css = read('assets/praesidium.css'); const home = read('index.html');
const evidence = JSON.parse(read('docs/e2e-external-workflow-evidence.json'));

test('one payout overview, three pillars, channel decisions in business language', () => {
  for (const x of ['Protect one payout from duplicate execution.','seller-1048-june','250.00 USDC',
    'Execution attempts','Permitted executions','Last verification','PROTECT','RECOVER','VERIFY',
    'API','Worker Retry','Manual Retry','ALLOW','DUPLICATE','CONFLICT','UNKNOWN','SETTLED',
    'UNKNOWN is neither failed nor settled']) assert.ok(dash.includes(x), x);
  for (const status of ['ALLOW','DUPLICATE','DUPLICATE_RISK','CONFLICT','UNKNOWN','SETTLED'])
    assert.ok(JUDGE_DEMO_STATUSES[status].length > 30, status);
});

test('guided demo exact order and evidence classes separated', () => {
  const steps = runJudgeDemo();
  assert.deepEqual(steps.map(s => s.title), [
    'Original marketplace payout','Duplicate execution risk without protection',
    'One ALLOW and two DUPLICATE decisions','Changed payment details produce CONFLICT',
    'Response loss after submission produces UNKNOWN','Ledger evidence resolves the payment to SETTLED']);
  assert.deepEqual(steps.map(s => s.status), ['ALLOW','DUPLICATE_RISK','DUPLICATE','CONFLICT','UNKNOWN','SETTLED']);
  assert.ok(steps.every(s => s.env.includes('SIMULATION')));
  for (const x of ['RECORDED TESTNET EVIDENCE','not a live','guided-next','guided-restart','aria-live="polite"'])
    assert.ok(dash.includes(x), x);
});

test('recorded explorer evidence is real, compact, responsive and accessible', () => {
  assert.ok(Number.isSafeInteger(evidence.ledger) && evidence.ledger > 0);
  assert.ok(dash.includes(String(evidence.ledger)));
  assert.ok(dash.includes(evidence.explorer));
  assert.ok(dash.includes(evidence.horizon));
  assert.ok(dash.includes('Praesidium signed 0 and submitted 0'));
  for (const x of ['.payout-hero','.channel-flow','.guided-progress','@media(max-width:860px)','@media(max-width:520px)'])
    assert.ok(css.includes(x), x);
  assert.ok(dash.includes('<details><summary>Technical evidence details</summary>'));
});

test('canonical simulated identity is consistent and testnet evidence stays separate', () => {
  assert.deepEqual({id:CANONICAL_PAYMENT.id,recipient:CANONICAL_PAYMENT.recipientName,
    asset:CANONICAL_PAYMENT.asset,amount:CANONICAL_PAYMENT.amount,changed:CANONICAL_PAYMENT.changedAmount},
    {id:'seller-1048-june',recipient:'Seller 1048',asset:'USDC',amount:'250.00',changed:'500.00'});
  for (const step of runJudgeDemo()) {
    assert.equal(step.paymentId, CANONICAL_PAYMENT.id);
    assert.equal(step.amount, '250.00'); assert.equal(step.asset, 'USDC');
    assert.equal(step.changedAmount, '500.00');
  }
  for (const page of [home, dash]) {
    assert.ok(page.includes('seller-1048-june')); assert.ok(page.includes('250.00 USDC'));
    assert.ok(page.includes('500.00 USDC')); assert.ok(page.includes('1 XLM'));
  }
  assert.match(dash, /Separate payment, separate evidence/);
  assert.equal(evidence.obligation.amount, '1'); assert.equal(evidence.obligation.asset, 'XLM');
});

test('status semantics: duplicate risk is never UNKNOWN', () => {
  assert.equal(JUDGE_DEMO_STATUS_LABELS.DUPLICATE_RISK, 'DUPLICATE RISK');
  assert.match(JUDGE_DEMO_STATUSES.DUPLICATE_RISK, /could execute without protection/);
  assert.match(JUDGE_DEMO_STATUSES.UNKNOWN, /Submission may have occurred/);
  const steps = runJudgeDemo();
  assert.equal(steps[1].status, 'DUPLICATE_RISK');
  assert.equal(steps.filter(s => s.status === 'UNKNOWN').length, 1);
  assert.ok(!/failed|settled/i.test(JUDGE_DEMO_STATUSES.UNKNOWN.replace('not yet confirmed','')));
});

test('shared navigation, guided-first hierarchy, responsive and accessibility hooks', () => {
  for (const label of ['Protect','Recover','Evidence','More'])
    assert.ok(home.includes(label), label);
  // dashboard: enterprise sidebar supersedes More (28 Dec brief)
  for (const label of ['Protect','Recover','Verify','class="sidebar"','class="tabs"'])
    assert.ok(dash.includes(label), label);
  assert.ok(home.includes("dashboard.html#guided-demo"));
  assert.ok(dash.includes('id="guided-demo"')); assert.ok(dash.includes('id="payment-evidence"'));
  for (const x of ['@media(max-width:768px)','@media(max-width:390px)','prefers-reduced-motion',
    ':focus-visible','min-height:44px','.decision.duplicate-risk']) assert.ok(css.includes(x), x);
  assert.ok(dash.includes('aria-live="polite"')); assert.ok(dash.includes('id="guided-restart" disabled'));
});
