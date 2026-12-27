// Marketplace risk operations (27 Dec 2026): policy profiles,
// exposure analytics, risk dashboard, recovery center, and the
// 1,000-payout simulation through the real cross-channel guard.
// Simulation accounting only — no savings or customer claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as S from '@stellar/stellar-sdk';
import { readFileSync } from 'node:fs';
import {
  POLICY_PROFILES, getPolicyProfile, analyzeExposure,
  buildRiskDashboard, buildRecoveryQueue, buildMarketplaceDemo1000,
} from '../src/marketplace-risk.mjs';

const key = (label) => S.StrKey.encodeEd25519PublicKey(
  createHash('sha256').update(label).digest());
const demo = () => buildMarketplaceDemo1000({
  sender: key('praesidium-demo1000-sender'),
  issuer: key('praesidium-demo1000-usdc-issuer'),
  destinations: Array.from({ length: 1000 },
    (_, i) => key(`praesidium-demo1000-seller-${i + 1}`)),
});

test('policy profiles: three explicit guardrail sets, unknown refused', () => {
  assert.deepEqual(Object.keys(POLICY_PROFILES),
    ['conservative', 'balanced', 'high-volume']);
  assert.equal(getPolicyProfile().id, 'balanced');
  assert.equal(getPolicyProfile('conservative').unknownAction, 'PAUSE_BATCH');
  assert.throws(() => getPolicyProfile('yolo'), /unknown policy profile/);
  for (const p of Object.values(POLICY_PROFILES))
    assert.equal(p.duplicateAction, 'BLOCK_AND_REPORT');
});

test('exposure analytics: stroop-exact, malformed counted not summed', () => {
  const e = analyzeExposure([
    { obligationId: 'a', channel: 'api', decision: 'ALLOW', amount: '10.5', recipient: 'Seller 1' },
    { obligationId: 'a', channel: 'worker-retry', decision: 'DUPLICATE', amount: '10.5', recipient: 'Seller 1' },
    { obligationId: 'b', channel: 'api', decision: 'UNKNOWN', amount: '2.25', recipient: 'Seller 2' },
    { obligationId: 'c', channel: 'api', decision: 'CONFLICT', amount: '1', recipient: 'Seller 3' },
    { obligationId: 'd', channel: 'api', decision: 'ALLOW', amount: 'not-a-number' },
    { obligationId: 'e', channel: 'api', decision: 'MAYBE', amount: '5' },
  ]);
  assert.equal(e.malformed, 2);
  assert.equal(e.permittedAmount, '10.5');
  assert.equal(e.duplicatePreventedAmount, '10.5');
  assert.equal(e.atRiskAmount, '3.25');
  assert.equal(e.byChannel['worker-retry'], 1);
  assert.match(e.note, /not claimed savings/);
});

test('risk dashboard: profile limits drive level and operator action', () => {
  const calm = buildRiskDashboard([
    { obligationId: 'a', channel: 'api', decision: 'ALLOW', amount: '10' },
  ]);
  assert.equal(calm.riskLevel, 'LOW');
  assert.equal(calm.operatorActionRequired, false);
  const hot = buildRiskDashboard(Array.from({ length: 6 }, (_, i) => ({
    obligationId: `u${i}`, channel: 'api', decision: 'UNKNOWN', amount: '10',
  })));
  assert.equal(hot.riskLevel, 'HIGH');
  assert.equal(hot.operatorActionRequired, true);
  assert.match(hot.reasons.join(' '), /UNKNOWN outcomes exceed/);
  const capped = buildRiskDashboard([
    { obligationId: 'big', channel: 'api', decision: 'ALLOW', amount: '6000' },
  ]);
  assert.equal(capped.riskLevel, 'MEDIUM');
  assert.match(capped.reasons.join(' '), /single-payout cap/);
});

test('recovery center: UNKNOWN/CONFLICT queued largest first, retry blocked', () => {
  const q = buildRecoveryQueue([
    { obligationId: 'small', decision: 'UNKNOWN', amount: '5', channel: 'api' },
    { obligationId: 'big', decision: 'CONFLICT', amount: '500', channel: 'manual-retry' },
    { obligationId: 'fine', decision: 'ALLOW', amount: '999', channel: 'api' },
  ]);
  assert.deepEqual(q.map(x => x.obligationId), ['big', 'small']);
  assert.ok(q.every(x => x.retryBlocked));
  assert.match(q[0].nextAction, /Human review/);
  assert.match(q[1].nextAction, /do not resend/);
  assert.match(q[1].evidenceNeeded, /Ledger transaction result/);
});

test('marketplace demo 1000: real guard decisions reconcile exactly', () => {
  const d = demo();
  assert.equal(d.classification, 'SIMULATION');
  assert.match(d.label, /no payment signed, submitted, or settled/);
  assert.equal(d.payouts, 1000);
  assert.equal(d.attempts, 1155);
  assert.equal(d.decisionChainValid, true);
  const e = d.dashboard.exposure;
  assert.equal(e.byDecision.ALLOW.count, 1000);
  assert.equal(e.byDecision.DUPLICATE.count, 140);
  assert.equal(e.byDecision.CONFLICT.count, 10);
  assert.equal(e.byDecision.UNKNOWN.count, 5);
  assert.equal(e.permittedAmount, '54100');
  assert.equal(e.duplicatePreventedAmount, '7040');
  assert.equal(e.atRiskAmount, '1305');
  assert.equal(d.dashboard.recoveryQueue.length, 15);
  assert.equal(d.dashboard.riskLevel, 'HIGH');
});

test('dashboard UI: Overview Protect Recover Evidence + risk section labelled', () => {
  const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  for (const label of ['>Overview<', '>Protect<', '>Recover<', '>Evidence<'])
    assert.ok(html.includes(label), label);
  assert.match(html, /id="risk-dashboard"/);
  assert.match(html, /Risk dashboard — marketplace batch/);
  assert.match(html, /Policy profiles/);
  assert.match(html, /Recovery center/);
  assert.match(html, /54,100 USDC/);
  assert.match(html, /not customer\s+data and not claimed savings/);
});
