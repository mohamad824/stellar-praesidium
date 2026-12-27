import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Protect Recover Evidence is the only main flow; analytics/policy live in Advanced', () => {
  const d = read('dashboard.html');
  const adv = d.indexOf('<details id="advanced">');
  assert.ok(adv > 0, 'Advanced details exists');
  for (const marker of ['id="risk-dashboard"', 'Policy profiles', 'Exposure analytics'])
    assert.ok(d.indexOf(marker) > adv, `${marker} is inside Advanced`);
  for (const marker of ['id="protect"', 'id="recovery"', 'id="payment-evidence"'])
    assert.ok(d.indexOf(marker) < adv, `${marker} is in the main flow`);
  assert.match(d, /main flow is <b>Protect → Recover → Evidence<\/b>/);
});

test('experimental features are hidden from homepage and judge demo surfaces', () => {
  const h = read('index.html');
  const adv = h.indexOf('<details id="advanced">');
  assert.ok(adv > 0);
  for (const term of ['autopilot', 'Soroban testnet', 'Performance — critical paths'])
    assert.ok(h.indexOf(term) > adv, `${term} hidden in Advanced on homepage`);
  const d = read('dashboard.html');
  const guided = d.slice(d.indexOf('id="guided-demo"'), d.indexOf('id="payment-evidence"'));
  for (const term of ['x402', 'MPP', 'autopilot', 'Policy profiles', 'analytics'])
    assert.ok(!guided.toLowerCase().includes(term.toLowerCase()), `guided demo hides ${term}`);
});

test('main demo is one simple case end to end', () => {
  const d = read('dashboard.html');
  assert.ok(d.includes('One case: first payment allowed, retry blocked, UNKNOWN checked, settlement verified'));
  for (const step of ['ALLOW', 'DUPLICATE', 'UNKNOWN', 'SETTLED'])
    assert.ok(d.includes(step), `demo shows ${step}`);
});
