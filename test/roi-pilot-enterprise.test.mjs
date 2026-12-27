// ROI separation, self-service pilot dataset, enterprise controls
// (27 Dec 2026). Exposure != expected loss != realized loss != saving.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateRoi, roiSensitivity } from '../src/internal/commercial.mjs';
import { parsePilotDatasetCsv, runPilotDataset,
  verifyPilotDatasetReport } from '../src/internal/pilot-dataset.mjs';
import { authorizeEnterpriseAction, retentionDecision,
  applyRetentionPolicy, ENTERPRISE_READINESS } from '../src/internal/enterprise.mjs';
import { signWebhookPayload, verifyWebhookSignature }
  from '../src/operator.mjs';

const base = { monthlyPayouts: 20000, averagePayoutUsd: 75,
  duplicateRate: 0.001, unknownRate: 0.005, investigationMinutes: 30,
  staffCostPerHourUsd: 35, subscriptionUsd: 499 };

test('ROI separates exposure, expected loss, realized loss, saving', () => {
  const r = calculateRoi(base);
  assert.equal(r.exposureUsd, 1500);            // 20 dup x $75 gross
  assert.equal(r.expectedLossUsd, 750);         // x loss probability 0.5
  assert.equal(r.expectedLossAvoidedUsd, 675);  // x effectiveness 0.9
  assert.equal(r.realizedLossUsd, null);        // never derived
  assert.match(r.realizedLossClassification, /NOT MEASURED/);
  assert.equal(r.estimatedInvestigationCostUsd, 2100);
  assert.equal(r.costSavingUsd, 1050);          // x reduction 0.5
  assert.equal(r.expectedBenefitUsd, 1725);     // loss avoided + saving
  assert.ok(r.exposureUsd > r.expectedLossUsd);
  // Operator-observed realized loss is reported, never added to benefit.
  const withRealized = calculateRoi({ ...base, realizedLossUsd: 4000 });
  assert.equal(withRealized.realizedLossUsd, 4000);
  assert.equal(withRealized.expectedBenefitUsd, r.expectedBenefitUsd);
  assert.match(withRealized.realizedLossClassification, /OBSERVED/);
  // Editable assumptions move only their own quantity.
  const certain = calculateRoi({ ...base, duplicateLossProbability: 1 });
  assert.equal(certain.expectedLossUsd, certain.exposureUsd);
  assert.equal(certain.costSavingUsd, r.costSavingUsd);
  assert.throws(() => calculateRoi({ duplicateLossProbability: 2 }),
    RangeError);
});

test('ROI sensitivity shows which assumption the verdict hinges on', () => {
  const s = roiSensitivity(base);
  assert.equal(s.baseExpectedBenefitUsd, 1725);
  const dup = s.rows.duplicateRate;
  assert.ok(dup[0].expectedBenefitUsd < dup[1].expectedBenefitUsd);
  assert.ok(dup[2].expectedBenefitUsd > dup[1].expectedBenefitUsd);
  // Subscription moves net only, never benefit.
  assert.equal(s.rows.subscriptionUsd[0].expectedBenefitUsd,
    s.rows.subscriptionUsd[2].expectedBenefitUsd);
  assert.ok(s.rows.subscriptionUsd[0].netBenefitUsd
    > s.rows.subscriptionUsd[2].netBenefitUsd);
  assert.match(s.classification, /ASSUMPTION/);
});

test('pilot dataset: operator rows replayed before vs after, sealed', () => {
  const rows = parsePilotDatasetCsv(readFileSync(
    new URL('../docs/examples/pilot-dataset-sample.csv', import.meta.url),
    'utf8'));
  const report = runPilotDataset(rows);
  assert.equal(report.before.duplicateExecutions, 2);
  assert.equal(report.before.duplicateExposure, 370);
  assert.equal(report.before.conflictingExecutions, 1);
  assert.equal(report.after.allowed, 2);
  assert.equal(report.after.duplicatesBlocked, 1);
  assert.equal(report.after.unknownRetriesBlocked, 1);
  assert.equal(report.after.blockedDuplicateExposure, 370);
  assert.equal(report.after.conflicts, 1);
  assert.equal(report.after.unknownHeld, 1);
  assert.deepEqual(report.after.decisions.map(d => d.decision),
    ['ALLOW', 'UNKNOWN', 'CONFLICT', 'ALLOW', 'DUPLICATE']);
  assert.equal(report.pilot, 0);
  assert.match(report.label, /not realized savings/);
  assert.equal(verifyPilotDatasetReport(report).ok, true);
  const tampered = structuredClone(report);
  tampered.after.duplicatesBlocked = 99;
  assert.equal(verifyPilotDatasetReport(tampered).ok, false);
  // Fail-closed input handling.
  assert.throws(() => parsePilotDatasetCsv('obligation_id,secret\nx,y'),
    /unknown column/);
  assert.throws(() => runPilotDataset([{ obligation_id: 'a',
    payer: 'S' + 'A'.repeat(55), beneficiary: 'G' + 'A'.repeat(55),
    amount: '1' }]), /secret key refused/);
  assert.throws(() => runPilotDataset([]), /empty/);
});

test('enterprise RBAC: separation of duties, unknown denied', () => {
  assert.equal(authorizeEnterpriseAction('viewer', 'evidence:read').allowed, true);
  assert.equal(authorizeEnterpriseAction('viewer', 'attempt:authorize').allowed, false);
  assert.equal(authorizeEnterpriseAction('operator', 'recovery:investigate').allowed, true);
  assert.equal(authorizeEnterpriseAction('operator', 'recovery:approve-retry').allowed, false);
  assert.equal(authorizeEnterpriseAction('admin', 'recovery:approve-retry').allowed, true);
  assert.equal(authorizeEnterpriseAction('superuser', 'evidence:read').code, 'UNKNOWN_ROLE');
  assert.equal(authorizeEnterpriseAction('admin', 'wallet:sign').code, 'UNKNOWN_ACTION');
});

test('retention: unresolved and legal-hold evidence always kept', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  const old = now - 400 * 86400000;
  assert.equal(retentionDecision({ status: 'UNKNOWN', createdAtMs: old },
    { retentionDays: 30 }, now).keep, true);
  assert.equal(retentionDecision({ status: 'CONFIRMED', legalHold: true,
    createdAtMs: old }, { retentionDays: 30 }, now).code, 'LEGAL_HOLD');
  assert.equal(retentionDecision({ status: 'CONFIRMED', createdAtMs: old },
    { retentionDays: 30 }, now).keep, false);
  assert.equal(retentionDecision({ status: 'CONFIRMED', createdAtMs: now },
    { retentionDays: 30 }, now).keep, true);
  assert.equal(retentionDecision({ status: 'CONFIRMED' },
    { retentionDays: 30 }, now).keep, true);
  const applied = applyRetentionPolicy([
    { id: 'a', status: 'UNKNOWN', createdAtMs: old },
    { id: 'b', status: 'FAILED', createdAtMs: old },
  ], { retentionDays: 30 }, now);
  assert.deepEqual([applied.keep, applied.eligibleForDeletion], [1, 1]);
});

test('signed webhooks (existing operator integration) verify; tamper/stale rejected', () => {
  const secret = 'operator-webhook-secret-0123456789';
  const ts = Math.floor(Date.parse('2026-12-27T12:00:00Z') / 1000);
  const body = '{"event":"duplicate_blocked"}';
  const sig = signWebhookPayload(body, secret, ts);
  assert.equal(verifyWebhookSignature(body, secret, ts, sig,
    { nowSec: ts }), true);
  assert.equal(verifyWebhookSignature('{"event":"settled"}', secret, ts,
    sig, { nowSec: ts }), false);
  assert.equal(verifyWebhookSignature(body, secret, ts, sig,
    { nowSec: ts + 3600 }), false);
  assert.ok(ENTERPRISE_READINESS.notClaimed
    .some(x => /No SSO/.test(x)));
});
