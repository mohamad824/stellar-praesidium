import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Protect Recover Evidence is the only main flow; analytics/ROI removed', () => {
  const d = read('dashboard.html');
  for (const marker of ['id="protect"', 'id="recovery"', 'id="payment-evidence"'])
    assert.ok(d.includes(marker), `${marker} in main flow`);
  for (const gone of ['id="risk-dashboard"','Policy profiles','Exposure analytics','ROI calculator','roi-calc','x402 agent payments'])
    assert.ok(!d.includes(gone), `${gone} removed from dashboard`);
  assert.match(d, /main flow is <b>Protect → Recover → Evidence<\/b>/);
});

test('experimental features removed from homepage and judge demo', () => {
  const h = read('index.html');
  for (const term of ['autopilot','Soroban testnet','Performance — critical paths','btn-sim'])
    assert.ok(!h.includes(term), `${term} removed from homepage`);
  const d = read('dashboard.html');
  const guided = d.slice(d.indexOf('id="guided-demo"'), d.indexOf('id="payment-evidence"'));
  for (const term of ['x402','MPP','autopilot','Policy profiles','analytics'])
    assert.ok(!guided.toLowerCase().includes(term.toLowerCase()), `guided demo hides ${term}`);
});

test('main demo is one simple case end to end', () => {
  const d = read('dashboard.html');
  assert.ok(d.includes('One case: first payment allowed, retry blocked, UNKNOWN checked, settlement verified'));
  for (const step of ['ALLOW', 'DUPLICATE', 'UNKNOWN', 'SETTLED'])
    assert.ok(d.includes(step), `demo shows ${step}`);
});
