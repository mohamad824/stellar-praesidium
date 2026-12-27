// Top-5 readiness gap closure: demo A-G, critical-path benchmark,
// distributed-reliability + validation aggregators, honest pilot
// zeros. These tests assert labels and invariants, not speed: a
// benchmark number is never asserted, only its shape and zero
// unexpected errors on a quick run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDistributedReliability }
  from '../scripts/distributed-reliability.mjs';
import { buildValidationResults, checkHonestyInvariants }
  from '../scripts/independent-validation.mjs';

const readJson = p => JSON.parse(readFileSync(
  new URL(`../${p}`, import.meta.url), 'utf8'));

test('distributed reliability: proven vs not-proven, fail-closed',
  () => {
    const d = buildDistributedReliability();
    assert.equal(d.pilot, 0);
    assert.equal(d.productionReady, false);
    const twoVm = d.proven[0];
    assert.match(twoVm.runId, /^\d+$/);
    assert.equal(twoVm.duplicate, 0);
    assert.match(twoVm.limits, /anti-affinity NOT guaranteed/);
    assert.ok(d.notProven.some(x => /production multi-host/.test(x)));
    // Truth audit (26 Dec 2026): PostgreSQL form is cross-host;
    // only production HA proof is not-proven.
    assert.ok(!d.notProven.some(x =>
      /multi-host shared burn\/authorization registry/.test(x)));
    assert.match(d.proven.at(-1).limits,
      /PostgreSQL burn registry are shared across hosts/);
    assert.match(d.proven.at(-1).limits, /not proof of production HA/);
    assert.throws(() => buildDistributedReliability({
      companion: { honestStatus: { postgresEvidence: 'nothing' } } }),
      /refusing to carry a stale distributed claim/);
  });

test('pilot metrics are honest zeros', () => {
  const m = readJson('docs/PILOT-METRICS.json');
  assert.equal(m.pilot.externalOperators, 0);
  assert.equal(m.pilot.willingnessToPay.measured, false);
  assert.equal(m.pilot.willingnessToPay.payingCustomers, 0);
  assert.equal(m.productionReady, false);
});

test('honesty invariants reject upgraded claims', () => {
  const companion = readJson('docs/INDEPENDENT-VALIDATION.json');
  const pilotMetrics = readJson('docs/PILOT-METRICS.json');
  assert.deepEqual(
    checkHonestyInvariants({ companion, pilotMetrics }), []);
  const upgraded = structuredClone(companion);
  upgraded.honestStatus.customerPilot = 1;
  assert.ok(checkHonestyInvariants(
    { companion: upgraded, pilotMetrics }).length > 0);
});

test('validation aggregator separates author/CI/external/pilot/production',
  async () => {
    const r = await buildValidationResults();
    assert.equal(r.categories.author.status, 'PROVEN_OPERATOR_RUN');
    assert.match(r.categories.ci.status, /WORKFLOWS_PRESENT/);
    // Consolidated 27 Dec 2026: 18 workflows -> 8 (eleven weekly
    // single-job files merged into weekly-assurance.yml). The bound
    // now guards against re-fragmentation, not for more files.
    assert.ok(r.categories.ci.workflowCount >= 5);
    assert.ok(r.categories.ci.workflowCount <= 10);
    for (const k of ['external', 'pilot', 'production'])
      assert.equal(r.categories[k].status, 'NOT_PROVEN', k);
    assert.equal(r.pilot, 0);
    assert.equal(r.independentReviewer, 0);
    assert.equal(r.productionReady, false);
  });
