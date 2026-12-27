import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICING_TIERS, PRICING_STATUS, calculateRoi, commercialAnalytics, prioritizedRecoveryQueue, auditReportCsv, auditReportJson, pilotMetrics, unitEconomics } from '../src/internal/commercial.mjs';

test('pricing tiers are labelled hypotheses, not validated demand', () => {
  assert.deepEqual(PRICING_TIERS.map((t) => t.id), ['starter', 'growth', 'enterprise']);
  assert.match(PRICING_STATUS, /HYPOTHESIS/);
  assert.match(PRICING_STATUS, /pilot 0/);
});

test('ROI: zero incident rates give exactly zero benefit; formula is visible', () => {
  const zero = calculateRoi({ monthlyPayouts: 20000, averagePayoutUsd: 75, subscriptionUsd: 499 });
  assert.equal(zero.potentialBenefitUsd, 0);
  assert.equal(zero.netBenefitUsd, -499);
  const base = calculateRoi({ monthlyPayouts: 20000, averagePayoutUsd: 75, duplicateRate: 0.001, unknownRate: 0.005, investigationMinutes: 30, staffCostPerHourUsd: 35, subscriptionUsd: 499 });
  assert.equal(base.duplicateIncidents, 20);
  assert.equal(base.estimatedDuplicateExposureUsd, 1500);
  assert.equal(base.breakEvenSubscriptionUsd, base.potentialBenefitUsd);
  assert.match(base.classification, /ASSUMPTION/);
  assert.throws(() => calculateRoi({ duplicateRate: 2 }), RangeError);
});

test('analytics: prevented exposure is not savings; formulas documented', () => {
  const a = commercialAnalytics([
    { decision: 'ALLOW', amount: 250, settlement: 'LEDGER_VERIFIED' },
    { decision: 'DUPLICATE', amount: 250 },
    { decision: 'UNKNOWN', amount: 100 },
    { decision: 'CONFLICT', amount: 500 },
  ]);
  assert.equal(a.protectedValue, 250);
  assert.equal(a.preventedDuplicateExposure, 250);
  assert.equal(a.atRiskValue, 600);
  assert.match(a.classification, /not confirmed savings/);
});

test('recovery queue: UNKNOWN never allows retry, largest exposure first', () => {
  const q = prioritizedRecoveryQueue([
    { id: 'a', status: 'UNKNOWN', amount: 10 },
    { id: 'b', status: 'UNKNOWN', amount: 900 },
    { id: 'c', status: 'CONFIRMED', amount: 5000 },
  ]);
  assert.deepEqual(q.map((x) => x.id), ['b', 'a']);
  assert.ok(q.every((x) => x.retryAllowed === false && x.decision === 'WAIT_FOR_VERIFICATION'));
});

test('audit exports: CSV escapes, JSON disclaims compliance certification', () => {
  const csv = auditReportCsv([{ id: 'x,1', status: 'UNKNOWN', amount: 5 }]);
  assert.match(csv, /"x,1"/);
  const json = JSON.parse(auditReportJson([{ id: 'x' }], '2026-12-27T00:00:00Z'));
  assert.match(json.classification, /not legal\/regulatory compliance/);
  assert.match(json.authenticity, /AUTHENTICITY_UNVERIFIED/);
});

test('pilot metrics and unit economics stay labelled synthetic/assumption', () => {
  const p = pilotMetrics([{ type: 'decision' }, { type: 'duplicate_blocked' }, { type: 'unknown_resolved', resolutionMinutes: 60 }]);
  assert.equal(p.duplicateAttemptsDetected, 1);
  assert.match(p.classification, /pilot count 0/);
  const u = unitEconomics({ customers: 10, monthlyPriceUsd: 499, infraCostPerCustomerUsd: 50, supportCostPerCustomerUsd: 49 });
  assert.equal(u.mrrUsd, 4990);
  assert.match(u.classification, /ASSUMPTION/);
});
