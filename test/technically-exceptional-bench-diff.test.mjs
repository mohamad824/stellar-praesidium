// Scale benchmark + differential verification (scripts/benchmark-scale.mjs,
// scripts/differential-verification.mjs). Fast, deterministic, no network:
// benchmark uses small sizes/targets here; differential runs without
// --testnet. The full-size runs are `node scripts/benchmark.mjs cpu:scale` and
// `node scripts/differential-verification.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runDifferential, sdpHashFromDocs, SDP_TESTNET_LEDGER,
} from '../scripts/differential-verification.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('verify:differential: no unclassified mismatch, honest classifications', async () => {
  const report = await runDifferential(); // no network by default
  assert.equal(report.kind,
    'stellar-praesidium/differential-verification/v1');
  assert.equal(report.verdict, 'PASS');
  assert.equal(report.summary.unclassified, 0);
  assert.ok(report.summary.totalVectors >= 40);
  assert.ok(report.summary.matches > 0);
  for (const m of report.mismatches) {
    assert.ok(['expected-divergence', 'bug', 'not-comparable']
      .includes(m.classification), `${m.id}: ${m.classification}`);
    assert.ok(m.rationale.length > 40, `${m.id} needs a rationale`);
  }
  // Known honest findings stay visible; the int64-overflow bug this
  // harness found on 26 Dec 2026 is fixed in stroopsOf, so those
  // vectors must now MATCH (regression guard, not tuned away).
  const byId = Object.fromEntries(report.mismatches.map(m => [m.id, m]));
  assert.equal(byId['amount-int64-overflow-1-stroop'], undefined);
  assert.equal(byId['amount-scientific'].classification,
    'expected-divergence');
  assert.equal(byId['address-muxed'].classification, 'expected-divergence');
  // Stroop-exact agreement where both sides accept.
  const vectors = Object.fromEntries(
    report.sections.sdkVsPraesidium.vectors.map(v => [v.id, v]));
  assert.equal(vectors['amount-int64-max'].result, 'MATCH');
  assert.equal(vectors['amount-int64-max'].sdk.stroops,
    '9223372036854775807');
  assert.equal(vectors['amount-int64-max'].praesidium.stroops,
    '9223372036854775807');
  assert.equal(vectors['amount-one-stroop'].sdk.stroops, '1');
  assert.equal(vectors['address-secret-seed'].result, 'MATCH');
  assert.equal(vectors['address-secret-seed'].sdk.accept, false);
  assert.equal(vectors['address-secret-seed'].praesidium.accept, false);
  assert.ok(!JSON.stringify(report).match(/\bS[A-Z2-7]{55}\b/),
    'report must never contain a seed-shaped string');
});

test('verify:differential: reconciliation fixture all match expectations', async () => {
  const report = await runDifferential();
  const cases = report.sections.reconciliationFixture.cases;
  assert.ok(cases.length >= 12);
  for (const c of cases)
    assert.equal(c.actual, c.expected, `${c.id}: ${c.detail}`);
  const statuses = new Set(cases.map(c => c.expected));
  for (const s of ['SETTLED_VERIFIED', 'DUPLICATE_PAYOUT',
    'INCORRECT_DESTINATION', 'INCORRECT_ASSET', 'INCORRECT_AMOUNT',
    'FAILED_ON_LEDGER', 'UNRESOLVED_UNKNOWN', 'MISSING_EVIDENCE'])
    assert.ok(statuses.has(s), `fixture covers ${s}`);
});

test('verify:differential: Python verifier NOT_COMPARABLE, JS receipt verified', async () => {
  const report = await runDifferential();
  const py = report.sections.pythonVerifier;
  assert.equal(py.status, 'NOT_COMPARABLE');
  assert.equal(py.classification, 'not-comparable');
  assert.equal(py.receiptFormat,
    'stellar-praesidium/verifiable-receipt/v1');
  assert.equal(py.pythonKnowsEcosystemFormat, false);
  if (py.pythonAvailable) assert.notEqual(py.pythonExitCode, 0,
    'Python verifier must not rubber-stamp an ecosystem receipt');
  assert.equal(py.jsVerifyIntact.integrity, 'VERIFIED');
  assert.equal(py.jsVerifyIntact.settlement, 'VERIFIED');
  assert.equal(py.jsVerifyTampered.integrity, 'INVALID');
});

test('verify:differential: testnet skipped by default, hash from SDP doc', async () => {
  const report = await runDifferential();
  assert.equal(report.sections.testnetReadBack.status, 'SKIPPED');
  assert.equal(report.sections.testnetReadBack.label, 'REAL TESTNET');
  const { hash, ledger } = sdpHashFromDocs();
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(ledger, SDP_TESTNET_LEDGER);
  assert.equal(SDP_TESTNET_LEDGER, 6_434_451);
});

test('verify:differential CLI --json --write --out exits 0, machine-readable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-diff-'));
  const out = join(dir, 'DIFFERENTIAL-VERIFICATION.json');
  const stdout = execFileSync(process.execPath,
    [join(ROOT, 'scripts/differential-verification.mjs'),
      '--json', '--write', '--out', out],
    { encoding: 'utf8', timeout: 60_000 });
  const report = JSON.parse(stdout);
  assert.equal(report.verdict, 'PASS');
  assert.equal(report.summary.unclassified, 0);
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).summary,
    report.summary);
});
