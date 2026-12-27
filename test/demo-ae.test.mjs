import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runDemoAE } from '../scripts/demo-ae.mjs';

test('demo A-E: five scenarios pass on real engines, labelled simulation', async () => {
  const r = await runDemoAE();
  assert.equal(r.pass, true);
  assert.deepEqual(r.scenarios.map(s => s.id), ['A', 'B', 'C', 'D', 'E']);
  assert.match(r.label, /LOCAL SIMULATION/);
  assert.match(r.scenarios[1].decision, /DUPLICATE_BLOCKED/);
  assert.match(r.scenarios[2].decision, /UNKNOWN_HELD/);
  assert.match(r.scenarios[4].decision, /REJECTED/);
  assert.ok(r.elapsedMs >= 0);
});
test('competition final: honest scorecard, market hierarchy, judge A-E', () => {
  const doc = readFileSync(new URL('../docs/COMPETITION-GRADE-FINAL.md', import.meta.url), 'utf8');
  assert.match(doc, /Market Fit \| 9.5 \| 5.5/);
  assert.match(doc, /pilot 0/i);
  assert.match(doc, /Willingness-to-pay evidence.*NONE/);
  const judge = readFileSync(new URL('../judge.html', import.meta.url), 'utf8');
  assert.match(judge, /Demo A–E/);
  assert.match(judge, /Protect a payout/); assert.match(judge, /Recover a payment/); assert.match(judge, /Verify settlement/);
  assert.match(judge, /90–180 seconds/);
});
