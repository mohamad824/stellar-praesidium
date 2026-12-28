import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('landing: one headline, supporting line, three benefits, two CTAs', () => {
  const s = read('index.html');
  assert.ok(s.includes('Protect Every Stellar Payout'));
  assert.ok(s.includes('Across Every Channel'));
  assert.ok(s.includes('Never Lose Track of a Stellar Payout')); // tagline in title/meta
  assert.ok(s.includes('without holding funds or signing transactions'));
  for (const b of ['Prevent duplicate payouts.', 'Recover uncertain payments safely.',
    'Verify settlement with ledger evidence.'])
    assert.ok(s.includes(b), `benefit: ${b}`);
  assert.ok(s.indexOf('Try the Demo') < s.indexOf('How It Works'));
});

test('dashboard: decision labels and six-step guided demo', () => {
  const s = read('dashboard.html');
  for (const l of ['ALLOWED', 'DUPLICATE BLOCKED', 'CONFLICT DETECTED',
    'NEEDS INVESTIGATION', 'VERIFIED', 'UNVERIFIED'])
    assert.ok(s.includes(l), `label: ${l}`);
  for (const step of ['A payout request arrives',
    'retried through another channel', 'changed payment amount',
    'uncertain outcome is held', 'Ledger evidence confirms settlement'])
    assert.ok(s.includes(step), `guided step: ${step}`);
  assert.ok(s.includes('SIMULATION'));
});

test('docs: seven-document judge path exists, Technical and Evidence layers named', () => {
  for (const f of ['README.md', 'docs/JUDGE-GUIDE.md', 'QUICKSTART.md',
    'DEMO.md', 'docs/MARKET-FIT.md', 'docs/PILOT-KIT.md',
    'docs/OPERATOR.md'])
    assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
  const idx = read('docs/INDEX.md');
  for (const l of ['One judge reading path — seven documents', 'Technical', 'Evidence'])
    assert.ok(idx.includes(l), `layer: ${l}`);
  assert.ok(read('docs/INDEX.md').includes('pilot 0'));
});
