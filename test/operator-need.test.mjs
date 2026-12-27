import test from 'node:test';
import assert from 'node:assert/strict';
import { runOperatorNeedComparison }
  from '../scripts/operator-need-comparison.mjs';

test('operator need A-F: baselines accept duplicates, Praesidium one claim', () => {
  const r = runOperatorNeedComparison();
  assert.equal(r.arms.noGuard.duplicateAccepted, 4);
  assert.equal(r.arms.standardIdempotencyPerRequestKey.duplicateAccepted, 4);
  assert.equal(r.arms.praesidium.acceptedClaims, 1);
  assert.equal(r.arms.praesidium.duplicateAccepted, 0);
});

test('operator need A-F: conflict, UNKNOWN hold, no false duplicate', () => {
  const r = runOperatorNeedComparison();
  assert.equal(r.arms.praesidium.conflictDetected, true);
  assert.equal(r.arms.praesidium.unknownHeld, true);
  assert.equal(r.arms.praesidium.falseDuplicate, 0);
  assert.equal(r.arms.praesidium.settledExactlyOnce, true);
});

test('operator need: fairness control and NOT VALIDATED demand stated', () => {
  const r = runOperatorNeedComparison();
  assert.equal(r.arms.standardIdempotencyPerRequestKey.controlSameKeyRetry,
    'REPLAYED_SAFE');
  assert.match(r.label, /SIMULATION/);
  assert.match(r.verdict, /NOT VALIDATED/);
  assert.match(r.fairness, /obligation-derived key/);
});

test('operator need G-J: restart, burst, cancelled, tenant isolation', () => {
  const x = runOperatorNeedComparison().extraPaths;
  assert.notEqual(x.restartAfterClaim, 'ALLOW');
  assert.equal(x.burst16Allow, 1);
  assert.equal(x.burst16Held, 15);
  assert.equal(x.cancelledResubmission, 'CONFLICT');
  assert.equal(x.otherTenantSameObligationId, 'ALLOW');
});

test('operator need: extra paths scope stated, no cross-instance claim', () => {
  const x = runOperatorNeedComparison().extraPaths;
  assert.match(x.scope, /single-host/);
  assert.match(x.scope, /demo:postgres:channels/);
});
