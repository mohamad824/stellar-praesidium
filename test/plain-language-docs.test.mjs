// Plain-language documentation guard (27 Dec 2026): essential judge docs
// explain in ordinary words; technical reference docs open with a plain
// summary before the engineering detail. Evidence is never removed to
// achieve this — limits (pilot 0, not production-ready) stay stated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('essential docs use plain language for the core story', () => {
  const readme = read('README.md');
  assert.match(readme, /seller can be paid twice/);
  assert.match(readme, /Who can approve signing, in plain terms/);
  assert.match(readme, /Deployment, in plain terms/);
  const judge = read('docs/JUDGE-GUIDE.md');
  assert.match(judge, /no customers yet, pilot 0/);
  assert.match(judge, /Why trust the decisions\?/);
  assert.match(read('docs/PROOF-MATRIX.md'), /How to read this page, in plain language/);
  assert.match(read('docs/MARKET-FIT.md'), /In plain language:/);
});

test('technical reference docs open with a plain summary', () => {
  for (const f of ['ARCHITECTURE.md', 'SECURITY.md', 'INTEGRATION.md', 'docs/TECHNICAL-REFERENCE.md']) {
    assert.match(read(f), /In plain language:/, f);
  }
});

test('simplification kept the honest limits and evidence labels', () => {
  const readme = read('README.md');
  assert.match(readme, /pilot 0, independent reviewer 0, security audit 0/);
  assert.match(readme, /Not production-ready/);
  assert.match(read('docs/PROOF-MATRIX.md'), /INDEPENDENTLY VERIFIED.*none/);
  assert.match(read('SECURITY.md'), /never holds keys, never signs/);
});
