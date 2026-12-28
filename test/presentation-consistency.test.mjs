import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runDemoScenario } from '../assets/payment-demo.mjs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const W = 'PROTECT → RECOVER → VERIFY';

test('three-pillar workflow identical on README, judge, dashboard, demo; VALIDATE inside PROTECT', () => {
  for (const f of ['README.md', 'judge.html', 'dashboard.html', 'DEMO.md', 'index.html']) {
    const t = read(f);
    assert.ok(t.includes(W), `${f} states the canonical workflow`);
    assert.ok(!t.includes('VALIDATE → PROTECT'), `${f} does not present VALIDATE as a separate stage`);
  }
});

test('one transaction end to end in guided scenario, simulation labelled', () => {
  const steps = runDemoScenario();
  assert.deepEqual(steps.map((s) => s.step.split(' ')[1]),
    ['VALIDATE', 'PROTECT', 'VALIDATE', 'RECOVER', 'VERIFY']);
  assert.ok(steps.every((s) => s.env.includes('REAL ENGINE')
    && s.env.includes('SIMULATION')));
  assert.ok(read('dashboard.html').includes('seller-1048-june'));
  assert.ok(read('DEMO.md').includes('One transaction, end to end'));
});

test('evidence classes and market evidence separated honestly', () => {
  for (const f of ['README.md', 'judge.html', 'dashboard.html', 'DEMO.md']) {
    const t = read(f);
    for (const k of ['SIMULATION', 'CI', 'REAL TESTNET', 'PRODUCTION'])
      assert.ok(t.includes(k), `${f} labels ${k}`);
  }
  assert.ok(read('README.md').includes('MARKET-FIT.md'));
  assert.ok(read('README.md').includes('pilot 0'));
});

test('cross-channel is the headline innovation; Rust-JS plain; need evidence without pilot claim', () => {
  for (const f of ['README.md', 'judge.html', 'index.html', 'docs/JUDGE-GUIDE.md']) {
    const s = read(f);
    assert.ok(s.includes('core innovation'), `${f} headlines the core innovation`);
    assert.ok(s.includes('Cross-Channel Payment Intent Protection'), `${f} names it`);
    assert.ok(s.includes('one business obligation'), `${f} states one obligation one claim`);
  }
  for (const f of ['README.md', 'judge.html', 'docs/JUDGE-GUIDE.md']) {
    const s = read(f);
    assert.ok(s.includes('rulebook and a referee'), `${f} explains Rust-JS plainly`);
    assert.ok(s.includes('never call each other'), `${f} states no runtime call`);
  }
  const j = read('judge.html');
  for (const k of ['$4.2M', '1.5%', '94–205', 'No customers, no pilot'])
    assert.ok(j.includes(k), `judge.html need evidence carries ${k}`);
});
