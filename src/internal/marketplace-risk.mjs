// Marketplace risk operations — Stellar Praesidium (27 Dec 2026).
//
// The operator-facing layer above cross-channel intent protection:
// policy profiles, exposure analytics, a risk dashboard summary, and
// a recovery-center queue, plus a deterministic 1,000-payout
// marketplace demo that runs every attempt through the real
// CrossChannelIntentGuard.
//
// Honesty bounds: analytics are arithmetic over the attempts the
// caller supplies — no market data, no customer data, no savings
// claim. The demo is SIMULATION (labelled in every output): amounts
// "prevented" are duplicate attempts the guard blocked in the
// simulation, not money saved for anyone. Pilot 0, independent
// reviewer 0, not production-ready. Praesidium never signs/submits.
import { CrossChannelIntentGuard, MemoryIntentStore, amountStroops }
  from '../cross-channel-intent.mjs';
import { sha256Hex } from '../sha256.mjs';

// --- Policy profiles -------------------------------------------------
// A profile is operator-chosen guardrails, not a risk model: caps and
// actions are explicit numbers the operator sets and can audit.
export const POLICY_PROFILES = Object.freeze({
  conservative: Object.freeze({
    id: 'conservative', label: 'Conservative',
    description: 'Small batches, human review early: low caps, any UNKNOWN or CONFLICT pauses the batch.',
    maxSinglePayout: '500', maxBatchExposure: '10000',
    maxUnknownCount: 0, maxConflictCount: 0,
    unknownAction: 'PAUSE_BATCH', conflictAction: 'HUMAN_REVIEW',
    duplicateAction: 'BLOCK_AND_REPORT',
  }),
  balanced: Object.freeze({
    id: 'balanced', label: 'Balanced',
    description: 'Default marketplace profile: duplicates blocked, a few UNKNOWN/CONFLICT held for the recovery center while the batch continues.',
    maxSinglePayout: '5000', maxBatchExposure: '100000',
    maxUnknownCount: 5, maxConflictCount: 5,
    unknownAction: 'HOLD_AND_INVESTIGATE', conflictAction: 'HUMAN_REVIEW',
    duplicateAction: 'BLOCK_AND_REPORT',
  }),
  'high-volume': Object.freeze({
    id: 'high-volume', label: 'High volume',
    description: 'Large payout runs: higher caps, UNKNOWN/CONFLICT queue to the recovery center with exposure limits still enforced.',
    maxSinglePayout: '50000', maxBatchExposure: '1000000',
    maxUnknownCount: 25, maxConflictCount: 25,
    unknownAction: 'HOLD_AND_INVESTIGATE', conflictAction: 'HUMAN_REVIEW',
    duplicateAction: 'BLOCK_AND_REPORT',
  }),
});

export function getPolicyProfile(id = 'balanced') {
  const p = POLICY_PROFILES[id];
  if (!p) throw new Error(`unknown policy profile: ${id} (known: ${Object.keys(POLICY_PROFILES).join(', ')})`);
  return p;
}

// --- Exposure analytics ----------------------------------------------
// attempts: [{ obligationId, channel, decision, amount, asset,
// recipient }] with decision in ALLOW/DUPLICATE/CONFLICT/UNKNOWN/
// HOLD/SETTLED. Amounts are decimal strings, summed in stroops.
const DECISIONS = ['ALLOW', 'DUPLICATE', 'CONFLICT', 'UNKNOWN', 'HOLD', 'SETTLED'];

function stroopsToDecimal(st) {
  const whole = st / 10000000n;
  const frac = String(st % 10000000n).padStart(7, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

export function analyzeExposure(attempts = []) {
  if (!Array.isArray(attempts)) throw new Error('analyzeExposure: attempts must be an array');
  const byDecision = Object.fromEntries(DECISIONS.map(d =>
    [d, { count: 0, amountStroops: 0n }]));
  const byChannel = new Map();
  const byRecipient = new Map();
  let total = 0n, malformed = 0;
  for (const a of attempts) {
    const st = amountStroops(a?.amount);
    if (st === null || !DECISIONS.includes(a?.decision)) { malformed++; continue; }
    total += st;
    byDecision[a.decision].count++;
    byDecision[a.decision].amountStroops += st;
    const ch = a.channel ?? 'unknown-channel';
    byChannel.set(ch, (byChannel.get(ch) ?? 0) + 1);
    if (a.decision === 'ALLOW' || a.decision === 'SETTLED') {
      const r = a.recipient ?? 'unknown-recipient';
      byRecipient.set(r, (byRecipient.get(r) ?? 0n) + st);
    }
  }
  const fmt = (x) => ({ count: x.count, amount: stroopsToDecimal(x.amountStroops) });
  const atRisk = byDecision.UNKNOWN.amountStroops + byDecision.CONFLICT.amountStroops;
  const permitted = byDecision.ALLOW.amountStroops + byDecision.SETTLED.amountStroops;
  const topRecipient = [...byRecipient.entries()]
    .sort((a, b) => (b[1] > a[1] ? 1 : -1))[0] ?? null;
  return {
    classification: 'OPERATOR-SUPPLIED ATTEMPTS — arithmetic only, no market data',
    attempts: attempts.length, malformed,
    totalAttemptedAmount: stroopsToDecimal(total),
    byDecision: Object.fromEntries(DECISIONS.map(d => [d, fmt(byDecision[d])])),
    byChannel: Object.fromEntries([...byChannel.entries()].sort()),
    permittedAmount: stroopsToDecimal(permitted),
    duplicatePreventedAmount: stroopsToDecimal(byDecision.DUPLICATE.amountStroops),
    atRiskAmount: stroopsToDecimal(atRisk),
    atRiskShareBps: total > 0n ? Number((atRisk * 10000n) / total) : 0,
    topRecipientShareBps: topRecipient && permitted > 0n
      ? Number((topRecipient[1] * 10000n) / permitted) : 0,
    note: 'Duplicate-prevented is blocked attempt value in the supplied data, not claimed savings.',
  };
}

// --- Risk dashboard + recovery center --------------------------------
export function buildRiskDashboard(attempts = [], { profileId = 'balanced' } = {}) {
  const profile = getPolicyProfile(profileId);
  const exposure = analyzeExposure(attempts);
  const reasons = [];
  const unknown = exposure.byDecision.UNKNOWN.count;
  const conflict = exposure.byDecision.CONFLICT.count;
  const overSingle = attempts.filter(a => {
    const st = amountStroops(a?.amount);
    return st !== null && st > amountStroops(profile.maxSinglePayout);
  }).length;
  if (unknown > profile.maxUnknownCount)
    reasons.push(`${unknown} UNKNOWN outcomes exceed the ${profile.id} limit of ${profile.maxUnknownCount} — ${profile.unknownAction}`);
  if (conflict > profile.maxConflictCount)
    reasons.push(`${conflict} CONFLICT outcomes exceed the ${profile.id} limit of ${profile.maxConflictCount} — ${profile.conflictAction}`);
  if (amountStroops(exposure.permittedAmount) > amountStroops(profile.maxBatchExposure))
    reasons.push(`permitted exposure ${exposure.permittedAmount} exceeds the ${profile.id} batch cap ${profile.maxBatchExposure}`);
  if (overSingle > 0)
    reasons.push(`${overSingle} attempt(s) above the ${profile.id} single-payout cap ${profile.maxSinglePayout}`);
  const level = reasons.length === 0 ? 'LOW'
    : (unknown > profile.maxUnknownCount || conflict > profile.maxConflictCount) ? 'HIGH' : 'MEDIUM';
  return {
    profile: { id: profile.id, label: profile.label, description: profile.description },
    riskLevel: level,
    operatorActionRequired: level !== 'LOW',
    reasons: reasons.length ? reasons : ['Within profile limits; duplicates blocked, nothing uncertain above threshold.'],
    exposure,
    recoveryQueue: buildRecoveryQueue(attempts),
    limits: 'Dashboard over supplied attempts only; pilot 0, independent reviewer 0, not production-ready.',
  };
}

// Recovery center: every UNKNOWN/CONFLICT, largest first, with the
// exact next action and evidence needed. Retry is always blocked
// until ledger evidence resolves the obligation.
export function buildRecoveryQueue(attempts = []) {
  return attempts
    .filter(a => a?.decision === 'UNKNOWN' || a?.decision === 'CONFLICT')
    .map(a => ({
      obligationId: a.obligationId ?? null,
      channel: a.channel ?? null,
      decision: a.decision,
      amount: a.amount, asset: a.asset ?? null,
      recipient: a.recipient ?? null,
      retryBlocked: true,
      nextAction: a.decision === 'UNKNOWN'
        ? 'Investigate by transaction hash on Horizon; do not resend until ledger evidence proves success or failure.'
        : 'Human review: same obligation arrived with changed details; confirm the correct payload before any new attempt.',
      evidenceNeeded: a.decision === 'UNKNOWN'
        ? 'Ledger transaction result matching sender, destination, asset, amount and memo.'
        : 'Operator confirmation of the intended amount/destination for this obligation.',
    }))
    .sort((x, y) => {
      const d = amountStroops(y.amount) - amountStroops(x.amount);
      return d > 0n ? 1 : d < 0n ? -1 : 0;
    });
}

// --- Marketplace demo: 1,000 payouts through the real guard ----------
// Deterministic SIMULATION. 1,000 seller obligations; every payout is
// attempted via API, a fixed slice is retried via worker/manual
// channels (duplicates), a smaller slice arrives with a changed
// amount (conflicts), and a few allowed payouts lose their response
// (UNKNOWN, held). Decisions come from CrossChannelIntentGuard, not
// from hardcoded outcomes; counts below are measured from its
// receipts and must reconcile.
export function buildMarketplaceDemo1000({ sender, issuer, destinations, nowMs = Date.UTC(2026, 11, 27, 9, 0, 0) } = {}) {
  if (!sender || !issuer) throw new Error('buildMarketplaceDemo1000: sender and issuer required');
  if (!Array.isArray(destinations) || destinations.length !== 1000)
    throw new Error('buildMarketplaceDemo1000: exactly 1000 destinations required');
  const guard = new CrossChannelIntentGuard(new MemoryIntentStore());
  const attempts = [];
  const amountFor = (i) => String(10 + (i % 90)); // 10..99 USDC, deterministic
  let unknownHeld = 0;
  for (let i = 0; i < 1000; i++) {
    const base = {
      tenantId: 'marketplace-demo', obligationId: `seller-${i + 1}-june`,
      sender, destination: destinations[i],
      asset: `USDC:${issuer}`, amount: amountFor(i),
      network: 'testnet', memo: 'seller payout',
    };
    const first = guard.evaluate(base, { channel: 'api', nowMs: nowMs + i });
    attempts.push({ obligationId: base.obligationId, channel: 'api',
      decision: first.decision, amount: base.amount, asset: 'USDC',
      recipient: `Seller ${i + 1}` });
    // Every 10th payout is retried by the worker; every 25th also by
    // a human in the dashboard. Same obligation, same payload.
    if (i % 10 === 0) {
      const r = guard.evaluate(base, { channel: 'worker-retry', nowMs: nowMs + 1000 + i });
      attempts.push({ obligationId: base.obligationId, channel: 'worker-retry',
        decision: r.decision, amount: base.amount, asset: 'USDC', recipient: `Seller ${i + 1}` });
    }
    if (i % 25 === 0) {
      const r = guard.evaluate(base, { channel: 'manual-retry', nowMs: nowMs + 2000 + i });
      attempts.push({ obligationId: base.obligationId, channel: 'manual-retry',
        decision: r.decision, amount: base.amount, asset: 'USDC', recipient: `Seller ${i + 1}` });
    }
    // Every 100th payout arrives again with a doubled amount.
    if (i % 100 === 50) {
      const changed = { ...base, amount: String(Number(base.amount) * 2) };
      const r = guard.evaluate(changed, { channel: 'api', nowMs: nowMs + 3000 + i });
      attempts.push({ obligationId: base.obligationId, channel: 'api',
        decision: r.decision, amount: changed.amount, asset: 'USDC', recipient: `Seller ${i + 1}` });
    }
    // Five allowed payouts lose their submission response: UNKNOWN,
    // held in the recovery center, never resent in this demo.
    if (i % 200 === 7 && first.decision === 'ALLOW') {
      guard.transition(first.intentId, 'SUBMITTED',
        { claimId: first.claimId, txHash: sha256Hex(`demo1000-tx-${i}`), nowMs: nowMs + 4000 + i });
      guard.transition(first.intentId, 'UNKNOWN',
        { claimId: first.claimId, nowMs: nowMs + 5000 + i });
      attempts.push({ obligationId: base.obligationId, channel: 'recovery',
        decision: 'UNKNOWN', amount: base.amount, asset: 'USDC', recipient: `Seller ${i + 1}` });
      unknownHeld++;
    }
  }
  const dashboard = buildRiskDashboard(attempts, { profileId: 'balanced' });
  const chain = guard.verifyChain();
  return {
    classification: 'SIMULATION',
    label: 'Deterministic simulation through the real cross-channel guard; no payment signed, submitted, or settled. Not customer data, not savings.',
    payouts: 1000,
    attempts: attempts.length,
    unknownHeld,
    decisionReceipts: guard.receipts().length,
    decisionChainValid: chain.ok,
    dashboard,
  };
}
