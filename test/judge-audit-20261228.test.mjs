// Judge audit 28 Dec 2026: one canonical 3-step proof path everywhere —
// guided demo (mechanism) -> shadow replay on own data (value) ->
// verify.sh with own seed (evidence). No competing "one command" claims,
// no buried shadow replay, no author-seed run dressed as independent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('README judge path is the canonical three steps in order', () => {
  const readme = read('README.md');
  const i = readme.indexOf('## Judge path');
  const section = readme.slice(i, readme.indexOf('## The problem', i));
  const demo = section.indexOf('npm run demo:60');
  const shadow = section.indexOf('Shadow replay');
  const verify = section.indexOf('RIVF_SEED=<your-own-seed> ./verify.sh');
  assert.ok(demo >= 0 && shadow > demo && verify > shadow, 'demo -> shadow -> verify order');
  assert.match(section, /contacts no network/);
  assert.match(section, /not a pilot; pilot 0/);
  assert.match(section, /does not make you an independent reviewer/);
});

test('judge guide and surfaces carry the same three-step path', () => {
  for (const [name, s] of [
    ['JUDGE-GUIDE', read('docs/JUDGE-GUIDE.md')],
    ['dashboard', read('dashboard.html')],
    ['index', read('index.html')],
    ['judge', read('judge.html')],
  ]) {
    assert.match(s, /shadow replay on your own|Shadow replay/i, name);
    assert.match(s, /RIVF_SEED=/, `${name} own-seed verify`);
    assert.match(s, /dashboard\.html#shadow-replay-wrap|#shadow-replay-wrap/, `${name} shadow link`);
  }
});

test('independent-validation entry point asks for the reviewer own seed', () => {
  const s = read('independent-validation/README.md');
  assert.match(s, /RIVF_SEED=<your-own-seed> \.\/verify\.sh/);
});

test('no companion self-links, split proof table, or simulated real-ledger mixing', () => {
  assert.ok(!read('docs/INDEPENDENT-VALIDATION.md').includes('[INDEPENDENT-VALIDATION.md](INDEPENDENT-VALIDATION.md)'));
  assert.ok(!read('docs/PROOF-MATRIX.md').includes('\n\n| Batch safety gate'));
  assert.ok(!read('examples/quickstart.mjs').includes('ledger: 6483203'));
  assert.match(read('docs/PILOT-KIT.md'), /--sender G\.\.\. --destination/);
});

test('guided VERIFY is operable: session chain verifies and tamper is rejected', async () => {
  const { runJudgeDemo } = await import('../assets/engine-demo.mjs');
  const steps = runJudgeDemo({ nowMs: Date.UTC(2026, 11, 28) });
  assert.equal(steps.length, 6);
  assert.ok(steps.session, 'guided session retained for VERIFY');
  const v = steps.session.verifyChain();
  assert.equal(v.ok, true);
  assert.ok(v.length >= 6);
  const t = steps.session.tamperCheck();
  assert.equal(t.genuine.ok, true);
  assert.equal(t.tampered.ok, false);
  const dash = read('dashboard.html');
  assert.match(dash, /guided-verify/);
  assert.match(dash, /guided-tamper/);
});

test('recover/verify standalone, live partial DONE, honest engine label', () => {
  const dash = read('dashboard.html');
  assert.match(dash, /Standalone entry: seed the demo UNKNOWN/);
  assert.ok(!dash.includes('No UNKNOWN payment in this session'));
  assert.ok(!dash.includes('production engine'));
  assert.ok(!read('index.html').includes('production engine'));
  assert.match(read('live.html'), /DONE \(partial\)/);
});
