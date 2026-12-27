// Commercial layer: pricing hypotheses, ROI model, analytics, audit export,
// recovery queue prioritization, pilot metrics. Every unmeasured number is
// labelled ASSUMPTION/HYPOTHESIS. Blocked duplicate exposure is never
// reported as confirmed savings. No custody, no signing, no submission.

export const PRICING_TIERS = Object.freeze([
  Object.freeze({ id: 'starter', name: 'Starter', audience: 'Small payment operators', monthlyUsdHypothesis: 99, obligationLimitPerMonth: 5000, features: ['Core duplicate protection', 'Basic UNKNOWN recovery', 'Basic settlement evidence', 'Limited API usage'] }),
  Object.freeze({ id: 'growth', name: 'Growth', audience: 'Marketplace and fintech operators', monthlyUsdHypothesis: 499, obligationLimitPerMonth: 50000, features: ['Cross-channel protection', 'Advanced recovery queue', 'Analytics dashboard', 'Webhooks', 'PostgreSQL deployment', 'Audit exports (JSON/CSV)'] }),
  Object.freeze({ id: 'enterprise', name: 'Enterprise', audience: 'High-volume payout operators', monthlyUsdHypothesis: 2499, obligationLimitPerMonth: null, features: ['Advanced access controls', 'Multiple environments', 'Custom evidence retention', 'Advanced audit capabilities', 'SLA options (hypothesis)', 'Priority support (hypothesis)', 'Enterprise deployment options'] }),
]);
export const PRICING_STATUS = 'HYPOTHESIS — no customer has agreed to pay; willingness-to-pay unmeasured, pilot 0';

const num = (v, name, { min = 0, max = Infinity } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new RangeError(`${name} must be a finite number in [${min}, ${max}]`);
  return n;
};
const r2 = (n) => Math.round(n * 100) / 100;

/** ROI model. All inputs are user estimates unless the caller measured them;
 *  outputs are projections, never observed savings. Zero incident rates
 *  yield exactly zero benefit. */
export function calculateRoi(input = {}) {
  const monthlyPayouts = num(input.monthlyPayouts ?? 0, 'monthlyPayouts');
  const averagePayoutUsd = num(input.averagePayoutUsd ?? 0, 'averagePayoutUsd');
  const duplicateRate = num(input.duplicateRate ?? 0, 'duplicateRate', { max: 1 });
  const unknownRate = num(input.unknownRate ?? 0, 'unknownRate', { max: 1 });
  const investigationMinutes = num(input.investigationMinutes ?? 30, 'investigationMinutes');
  const staffCostPerHourUsd = num(input.staffCostPerHourUsd ?? 35, 'staffCostPerHourUsd');
  const subscriptionUsd = num(input.subscriptionUsd ?? 0, 'subscriptionUsd');
  const duplicateIncidents = monthlyPayouts * duplicateRate;
  const unknownIncidents = monthlyPayouts * unknownRate;
  const duplicateExposureUsd = duplicateIncidents * averagePayoutUsd;
  const investigationCostUsd = (duplicateIncidents + unknownIncidents) * (investigationMinutes / 60) * staffCostPerHourUsd;
  const potentialBenefitUsd = duplicateExposureUsd + investigationCostUsd;
  const netBenefitUsd = potentialBenefitUsd - subscriptionUsd;
  return {
    classification: 'ASSUMPTION — model projection from user-supplied estimates, not observed savings',
    inputs: { monthlyPayouts, averagePayoutUsd, duplicateRate, unknownRate, investigationMinutes, staffCostPerHourUsd, subscriptionUsd },
    duplicateIncidents: r2(duplicateIncidents), unknownIncidents: r2(unknownIncidents),
    estimatedDuplicateExposureUsd: r2(duplicateExposureUsd),
    estimatedInvestigationCostUsd: r2(investigationCostUsd),
    potentialBenefitUsd: r2(potentialBenefitUsd),
    netBenefitUsd: r2(netBenefitUsd),
    roiPercent: subscriptionUsd > 0 ? r2((netBenefitUsd / subscriptionUsd) * 100) : null,
    breakEvenSubscriptionUsd: r2(potentialBenefitUsd),
    formula: 'benefit = payouts*duplicateRate*avgPayout + (duplicate+unknown incidents)*investigationHours*staffCost; net = benefit - subscription',
  };
}

/** Analytics over supplied attempts. Amounts are exposure accounting over the
 *  supplied data only; prevented exposure is not confirmed savings. */
export function commercialAnalytics(attempts = []) {
  if (!Array.isArray(attempts)) throw new TypeError('attempts must be an array');
  const sum = (rows) => r2(rows.reduce((a, x) => a + num(x.amount ?? 0, 'amount'), 0));
  const by = (d) => attempts.filter((a) => a.decision === d);
  const allow = by('ALLOW'), dup = by('DUPLICATE'), conflict = by('CONFLICT'), unknown = by('UNKNOWN');
  const settled = attempts.filter((a) => a.settlement === 'VERIFIED' || a.settlement === 'LEDGER_VERIFIED');
  return {
    classification: 'MEASURED over supplied attempts only; prevented exposure is not confirmed savings',
    totalAttempts: attempts.length,
    protectedObligations: allow.length,
    protectedValue: sum(allow),
    duplicateAttemptsBlocked: dup.length,
    preventedDuplicateExposure: sum(dup),
    conflictingAttempts: conflict.length,
    unknownAttempts: unknown.length,
    atRiskValue: r2(sum(conflict) + sum(unknown)),
    settledVerified: settled.length,
    settlementVerificationRate: allow.length ? r2(settled.length / allow.length) : null,
    formulas: {
      protectedValue: 'sum(amount where decision=ALLOW)',
      preventedDuplicateExposure: 'sum(amount where decision=DUPLICATE) — exposure stopped, not savings',
      atRiskValue: 'sum(amount where decision in CONFLICT, UNKNOWN)',
      settlementVerificationRate: 'settledVerified / protectedObligations',
    },
  };
}

/** Recovery queue: UNKNOWN/CONFLICT first by exposure then age. UNKNOWN is
 *  never permission to resend. */
export function prioritizedRecoveryQueue(obligations = [], now = Date.now()) {
  return obligations
    .filter((o) => ['UNKNOWN', 'CONFLICT', 'HOLD'].includes(o.status))
    .map((o) => ({
      id: o.id, status: o.status, amount: num(o.amount ?? 0, 'amount'),
      ageHours: o.createdAt ? r2(Math.max(0, (now - Date.parse(o.createdAt)) / 3600000)) : null,
      decision: o.status === 'UNKNOWN' ? 'WAIT_FOR_VERIFICATION' : 'REQUIRES_OPERATOR_REVIEW',
      retryAllowed: false,
      evidenceNeeded: o.status === 'UNKNOWN'
        ? 'Fresh Horizon/RPC ledger evidence for the original transaction hash'
        : 'Operator review of the changed payment details against the original obligation',
    }))
    .sort((a, b) => b.amount - a.amount || (b.ageHours ?? 0) - (a.ageHours ?? 0));
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export function auditReportCsv(rows = []) {
  const cols = ['id', 'status', 'decision', 'amount', 'asset', 'channel', 'ledger', 'txHash', 'evidenceLevel', 'timestamp'];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}
export function auditReportJson(rows = [], generatedAt = new Date().toISOString()) {
  return JSON.stringify({
    generatedAt, classification: 'Audit export — cryptographic integrity is not legal/regulatory compliance certification',
    authenticity: 'AUTHENTICITY_UNVERIFIED unless receipts are signed and the issuer key is pinned',
    rows,
  }, null, 2);
}

/** Pilot metrics from labelled events; synthetic until an external operator runs it. */
export function pilotMetrics(events = []) {
  const count = (t) => events.filter((e) => e.type === t).length;
  const decisions = count('decision');
  const resolved = events.filter((e) => e.type === 'unknown_resolved' && Number.isFinite(e.resolutionMinutes));
  return {
    classification: 'SYNTHETIC until an external operator pilot runs; pilot count 0',
    duplicateAttemptsDetected: count('duplicate_blocked'),
    falsePositiveDecisions: count('false_positive'),
    falsePositiveRate: decisions ? r2(count('false_positive') / decisions) : null,
    unknownResolved: resolved.length,
    meanUnknownResolutionMinutes: resolved.length ? r2(resolved.reduce((a, e) => a + e.resolutionMinutes, 0) / resolved.length) : null,
    manualInterventions: count('manual_intervention'),
  };
}

/** Unit economics scenarios — all assumptions, no measured CAC or margin. */
export function unitEconomics({ customers = 0, monthlyPriceUsd = 0, infraCostPerCustomerUsd = 0, supportCostPerCustomerUsd = 0 } = {}) {
  const c = num(customers, 'customers'), p = num(monthlyPriceUsd, 'monthlyPriceUsd');
  const cost = num(infraCostPerCustomerUsd, 'infraCostPerCustomerUsd') + num(supportCostPerCustomerUsd, 'supportCostPerCustomerUsd');
  const mrr = c * p, gross = c * (p - cost);
  return {
    classification: 'ASSUMPTION — no measured customers, CAC, or willingness-to-pay',
    customers: c, monthlyPriceUsd: p, costPerCustomerUsd: r2(cost),
    mrrUsd: r2(mrr), grossProfitUsd: r2(gross),
    grossMarginPercent: mrr > 0 ? r2((gross / mrr) * 100) : null,
  };
}
