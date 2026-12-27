import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runJudgeDemo, JUDGE_DEMO_STATUSES } from '../assets/payment-demo.mjs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const dash = read('dashboard.html'); const css = read('assets/praesidium.css');
const evidence = JSON.parse(read('docs/e2e-external-workflow-evidence.json'));

test('one payout overview, four stages, channel decisions in business language', () => {
  for (const x of ['Protect one payout from duplicate execution.','seller-1048-june','250.00 USDC',
    'Execution attempts','Permitted executions','Last verification','VALIDATE','PROTECT','RECOVER','VERIFY',
    'API','Worker Retry','Manual Retry','ALLOW','DUPLICATE','CONFLICT','UNKNOWN','SETTLED',
    'UNKNOWN is neither failed nor settled']) assert.ok(dash.includes(x), x);
  for (const status of ['ALLOW','DUPLICATE','CONFLICT','UNKNOWN','SETTLED'])
    assert.ok(JUDGE_DEMO_STATUSES[status].length > 30, status);
});

test('guided demo exact order and evidence classes separated', () => {
  const steps = runJudgeDemo();
  assert.deepEqual(steps.map(s => s.title), [
    'The original payment','Duplicate risk without protection','One ALLOW, two duplicates stopped',
    'Changed amount needs review','Uncertain outcome held safely','Settlement verified']);
  assert.deepEqual(steps.map(s => s.status), ['ALLOW','UNKNOWN','DUPLICATE','CONFLICT','UNKNOWN','SETTLED']);
  assert.ok(steps.every(s => s.env.includes('SIMULATION')));
  for (const x of ['RECORDED TESTNET EVIDENCE','not a live','guided-next','guided-restart','aria-live="polite"'])
    assert.ok(dash.includes(x), x);
});

test('recorded explorer evidence is real, compact, responsive and accessible', () => {
  assert.equal(evidence.ledger, 6465424);
  assert.ok(dash.includes(evidence.explorer));
  assert.ok(dash.includes(evidence.horizon));
  assert.ok(dash.includes('Praesidium signed 0 and submitted 0'));
  for (const x of ['.payout-hero','.channel-flow','.guided-progress','@media(max-width:860px)','@media(max-width:520px)'])
    assert.ok(css.includes(x), x);
  assert.ok(dash.includes('<details><summary>Technical evidence details</summary>'));
});
