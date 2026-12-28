// Final quality: one product identity (Praesidium); the historical
// Praesidium bin alias/shims were removed 27 Dec 2026 (protocol aegis-*
// identifiers remain for evidence compatibility),
// one judge demo command + one full-validation command.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('only binary is praesidium; no aegis alias or shim remains', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(pkg.bin, { praesidium: 'bin/praesidium.mjs' });
  const help = execFileSync(process.execPath, ['bin/praesidium.mjs'], { encoding: 'utf8' });
  assert.match(help, /Usage: praesidium check/);
  assert.doesNotMatch(help, /aegis (recover|demo|rest|benchmark|verify)/);
  assert.doesNotMatch(help, /benchmark/, 'benchmark is archived internal tooling, not a CLI command');
  const version = execFileSync(process.execPath, ['bin/praesidium.mjs', '--version'], { encoding: 'utf8' });
  assert.match(version, /stellar-praesidium/);
});

test('one judge demo command and one full-validation command', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['demo:60'], 'node scripts/judge-path.mjs');
  assert.equal(pkg.scripts['validate:full'], undefined);
  // CLI simplification 28 Dec 2026: overlapping judge/proof/scorecard
  // aliases removed; the scripts stay as internal tooling only.
  for (const gone of ['demo', 'judge', 'judge:path', 'proof', 'judge:scorecard'])
    assert.equal(pkg.scripts[gone], undefined, `${gone} alias removed`);
  assert.deepEqual(Object.keys(pkg.scripts).sort(),
    ['demo:60', 'demo:channels', 'demo:postgres:channels', 'docs:check',
     'example', 'test', 'typecheck', 'validate', 'verify:passport']);
  assert.match(pkg.scripts.validate, /scripts\/validate\.mjs/);
  assert.match(read('README.md'), /npm run demo:60/);
  assert.match(read('README.md'), /npm run validate/);
});

test('judge surfaces carry no active Praesidium branding; timeout story first', () => {
  for (const f of ['README.md', 'index.html', 'start.html', 'dashboard.html', 'judge.html', 'compare.html']) {
    assert.doesNotMatch(read(f), /aegis/i, `${f} must not carry active Praesidium branding`);
  }
  const sentence = 'When a network timeout leaves a marketplace unsure whether a seller was paid';
  assert.ok(read('index.html').includes(sentence));
  assert.ok(read('README.md').includes(sentence));
});

test('aegis removal explained; protocol identifiers retained, not identity', () => {
  for (const f of ['QUICKSTART.md', 'docs/TECHNICAL-REFERENCE.md']) {
    assert.match(read(f), /shims were removed/, f);
    assert.match(read(f), /not an[\s>]+active product[\s>]+identity/, f);
  }
  // Current docs must teach the praesidium commands, never a shim.
  for (const f of ['docs/archive/BENCHMARKS.md', 'docs/INDEPENDENT-VALIDATION.md', 'DEMO.md',
    'docs/INTERFACES.md', 'docs/examples/README.md',
    'docs/JUDGE-GUIDE.md', 'docs/TECHNICAL-REFERENCE.md']) {
    assert.doesNotMatch(read(f), /bin\/aegis/, `${f} must not teach shim commands`);
  }
});

test('one product identity: CLAIMS headline and feature inventory pillars', () => {
  const claims = read('CLAIMS.md');
  assert.doesNotMatch(claims, /GateCheck \+ SettleBack =/);
  assert.match(claims, /One product: Stellar Praesidium — PROTECT → RECOVER → VERIFY/);
  assert.match(claims, /Provenance note: GateCheck and SettleBack are historical/);
  const inv = read('docs/INDEX.md');
  for (const cap of ['cross-channel intent', 'UNKNOWN recovery',
    'settlement verification', 'receipts', 'CORE', 'SUPPORTING']) {
    assert.ok(inv.includes(cap), cap);
  }
  assert.match(inv, /three pillars; checking a payment is valid is the first part of PROTECT/);
});

test('no legacy Aegis product identity in active code, env, or workflows', () => {
  // Protocol identifiers (aegis-* formats, aegis_* tables/tools) stay
  // for evidence compatibility; product identity must be Praesidium.
  const legacy = ['create' + 'AegisServer', 'AEGIS' + '_', 'aegis' + '-anchor',
    'aegis' + '-kernel', 'deploy-' + 'aegis'];
  const roots = ['src', 'bin', 'scripts', 'demo', '.github', 'contracts',
    'rust/src', 'rust/tests', 'docker-compose.yml'];
  let out = '';
  try {
    out = execFileSync('git', ['grep', '-nE', legacy.join('|'), '--', ...roots],
      { encoding: 'utf8' }).trim();
  } catch (e) { if (e.status !== 1) throw e; } // git grep: 1 = no matches
  assert.equal(out, '', `legacy identity remains:\n${out}`);
  assert.match(read('src/rest.mjs'), /export function createPraesidiumServer/);
});
