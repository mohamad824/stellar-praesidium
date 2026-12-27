// Adoption surface (27 Dec 2026): external consumers must be able
// to import the documented subpath, and the published tarball must
// not ship tests/screenshots/parity vectors. The judge scorecard
// must keep mapping rubric claims to checks that actually run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(
  new URL('../package.json', import.meta.url), 'utf8'));

test('exports map resolves main, top5 subpath and types', async () => {
  assert.equal(pkg.exports['.'].default, './src/index.mjs');
  assert.equal(pkg.exports['./top5'].default, './src/top5.mjs');
  assert.equal(pkg.exports['.'].types, './types/praesidium.d.ts');
  assert.equal(pkg.types, 'types/praesidium.d.ts');
  const main = await import('stellar-praesidium');
  assert.equal(typeof main.PraesidiumClient, 'function');
  const top5 = await import('stellar-praesidium/top5');
  assert.equal(typeof top5.inspectTransaction, 'function');
});

test('files whitelist ships runtime only, not tests or evidence bulk', () => {
  for (const needed of ['src', 'bin', 'types', 'examples'])
    assert.ok(pkg.files.includes(needed), `files missing ${needed}`);
  for (const bulk of ['test', 'docs', 'test-vectors', 'rust'])
    assert.ok(!pkg.files.includes(bulk), `files must not ship ${bulk}`);
});

test('judge scorecard runs green and keeps honest limits', () => {
  const out = execFileSync('node', ['scripts/judge-scorecard.mjs'],
    { encoding: 'utf8' });
  assert.match(out, /7\/7 checks pass/);
  assert.match(out, /pilot 0/);
  assert.match(out, /AUTHENTICITY_UNVERIFIED/);
  assert.doesNotMatch(out, /FAIL/);
});
