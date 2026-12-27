// Ecosystem complementarity: Praesidium beside Stellar infrastructure,
// never replacing it. SDK preparation is real and unsigned; signing and
// submission stay external and are not performed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runEcosystemDemo } from '../scripts/demo-ecosystem.mjs';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('ecosystem demo: SDK prepares unsigned, one ALLOW reaches signer',
  async () => {
    const r = await runEcosystemDemo();
    assert.match(r.label, /LOCAL SIMULATION/);
    assert.equal(r.signerHandOffs, 1);
    assert.equal(r.signedByPraesidium, 0);
    assert.equal(r.submittedByPraesidium, 0);
    const results = r.steps.map(s => s.result);
    assert.ok(results.includes('SDK_PREPARATION_REAL_UNSIGNED'));
    assert.ok(results.includes('ONE_ALLOW_TWO_DUPLICATE'));
    assert.ok(results.includes('CONFLICT'));
    assert.ok(results.includes('UNKNOWN_HELD'));
    assert.ok(results.includes('SETTLED_EXACTLY_ONCE'));
    for (const role of ['stellarSdk', 'horizonRpc', 'sdp', 'wallet',
      'signer', 'praesidium'])
      assert.ok(r.responsibilities[role], `responsibility: ${role}`);
  });

test('ecosystem demo script never signs, holds keys, or submits', () => {
  const src = read('scripts/demo-ecosystem.mjs');
  assert.doesNotMatch(src, /fromSecret|submitTransaction|\.sign\(/);
  assert.match(src, /TransactionBuilder/);
  assert.match(src, /signatures\.length === 0/);
});

test('compare page: responsibility map, diagram, positioning', () => {
  const html = read('compare.html');
  assert.match(html, /non-custodial payment assurance layer/);
  assert.match(html, /Ecosystem responsibility map/);
  for (const tool of ['Stellar SDK', 'Horizon / RPC', 'SDP', 'Wallet',
    'Signer', 'Praesidium'])
    assert.ok(html.includes(tool), `compare names ${tool}`);
  assert.match(html, /MARKETPLACE \/ PAYMENT APPLICATION/);
  assert.match(html, /EXISTING STELLAR INFRASTRUCTURE/);
  assert.match(html, /demo-ecosystem\.mjs/);
  assert.match(read('README.md'),
    /non-custodial payment assurance layer that complements/);
});
