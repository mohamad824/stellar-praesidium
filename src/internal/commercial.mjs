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

/** ROI engine v2 (27 Dec 2026): four quantities are kept separate and
 *  never conflated —
 *    exposureUsd        gross duplicate value at risk (attempts x amount)
 *    expectedLossUsd    exposure x duplicateLossProbability (the share of
 *                       duplicates that would actually settle AND stay
 *                       unrecovered — an editable assumption, default 0.5)
 *    realizedLossUsd    operator-observed loss only; null = not measured,
 *                       never derived from the model, never added to benefit
 *    costSavingUsd      expected operational saving (investigation cost x
 *                       investigationReductionRate), separate from loss
 *  Expected benefit = expectedLoss x preventionEffectiveness + costSaving.
 *  All rates are editable assumptions; outputs are projections, never
 *  observed savings. Zero incident rates yield exactly zero benefit. */
export function calculateRoi(input = {}) {
  const monthlyPayouts = num(input.monthlyPayouts ?? 0, 'monthlyPayouts');
  const averagePayoutUsd = num(input.averagePayoutUsd ?? 0, 'averagePayoutUsd');
  const duplicateRate = num(input.duplicateRate ?? 0, 'duplicateRate', { max: 1 });
  const unknownRate = num(input.unknownRate ?? 0, 'unknownRate', { max: 1 });
  const investigationMinutes = num(input.investigationMinutes ?? 30, 'investigationMinutes');
  const staffCostPerHourUsd = num(input.staffCostPerHourUsd ?? 35, 'staffCostPerHourUsd');
  const subscriptionUsd = num(input.subscriptionUsd ?? 0, 'subscriptionUsd');
  const duplicateLossProbability = num(input.duplicateLossProbability ?? 0.5, 'duplicateLossProbability', { max: 1 });
  const preventionEffectiveness = num(input.preventionEffectiveness ?? 0.9, 'preventionEffectiveness', { max: 1 });
  const investigationReductionRate = num(input.investigationReductionRate ?? 0.5, 'investigationReductionRate', { max: 1 });
  const realizedLossUsd = input.realizedLossUsd == null ? null
    : num(input.realizedLossUsd, 'realizedLossUsd');
  const duplicateIncidents = monthlyPayouts * duplicateRate;
  const unknownIncidents = monthlyPayouts * unknownRate;
  const exposureUsd = duplicateIncidents * averagePayoutUsd;
  const expectedLossUsd = exposureUsd * duplicateLossProbability;
  const expectedLossAvoidedUsd = expectedLossUsd * preventionEffectiveness;
  const investigationCostUsd = (duplicateIncidents + unknownIncidents) * (investigationMinutes / 60) * staffCostPerHourUsd;
  const costSavingUsd = investigationCostUsd * investigationReductionRate;
  const expectedBenefitUsd = expectedLossAvoidedUsd + costSavingUsd;
  const netBenefitUsd = expectedBenefitUsd - subscriptionUsd;
  return {
    classification: 'ASSUMPTION — model projection from editable user-supplied estimates; exposure is not expected loss, expected loss is not realized loss, and neither is observed savings',
    inputs: { monthlyPayouts, averagePayoutUsd, duplicateRate, unknownRate, investigationMinutes, staffCostPerHourUsd, subscriptionUsd, duplicateLossProbability, preventionEffectiveness, investigationReductionRate, realizedLossUsd },
    duplicateIncidents: r2(duplicateIncidents), unknownIncidents: r2(unknownIncidents),
    exposureUsd: r2(exposureUsd),
    expectedLossUsd: r2(expectedLossUsd),
    expectedLossAvoidedUsd: r2(expectedLossAvoidedUsd),
    realizedLossUsd: realizedLossUsd == null ? null : r2(realizedLossUsd),
    realizedLossClassification: realizedLossUsd == null
      ? 'NOT MEASURED — supply realizedLossUsd from your own records; the model never derives it'
      : 'OBSERVED — operator-supplied realized loss; reported separately, never added to projected benefit',
    estimatedInvestigationCostUsd: r2(investigationCostUsd),
    costSavingUsd: r2(costSavingUsd),
    expectedBenefitUsd: r2(expectedBenefitUsd),
    // Legacy aliases (same values, kept for existing callers):
    estimatedDuplicateExposureUsd: r2(exposureUsd),
    potentialBenefitUsd: r2(expectedBenefitUsd),
    netBenefitUsd: r2(netBenefitUsd),
    roiPercent: subscriptionUsd > 0 ? r2((netBenefitUsd / subscriptionUsd) * 100) : null,
    breakEvenSubscriptionUsd: r2(expectedBenefitUsd),
    formula: 'exposure = payouts*duplicateRate*avgPayout; expectedLoss = exposure*duplicateLossProbability; lossAvoided = expectedLoss*preventionEffectiveness; costSaving = (duplicate+unknown incidents)*investigationHours*staffCost*investigationReductionRate; expectedBenefit = lossAvoided + costSaving; net = expectedBenefit - subscription; realizedLoss is operator-observed only',
  };
}

/** One-at-a-time sensitivity: vary each editable assumption by the given
 *  factors (rates clamped to 1) and report expected benefit + net, so the
 *  operator sees which unmeasured input the verdict hinges on. */
export function roiSensitivity(input = {}, factors = [0.5, 1, 2]) {
  const base = calculateRoi(input);
  const keys = ['duplicateRate', 'unknownRate', 'averagePayoutUsd',
    'duplicateLossProbability', 'preventionEffectiveness',
    'investigationReductionRate', 'investigationMinutes',
    'staffCostPerHourUsd', 'subscriptionUsd'];
  const rows = {};
  for (const k of keys) {
    rows[k] = factors.map((f) => {
      const raw = (base.inputs[k] ?? 0) * f;
      const v = k.endsWith('Rate') || k.endsWith('Probability')
        || k.endsWith('Effectiveness') ? Math.min(raw, 1) : raw;
      const r = calculateRoi({ ...base.inputs, [k]: v });
      return { factor: f, value: r2(v), exposureUsd: r.exposureUsd,
        expectedLossUsd: r.expectedLossUsd,
        expectedBenefitUsd: r.expectedBenefitUsd,
        netBenefitUsd: r.netBenefitUsd };
    });
  }
  return { classification: 'ASSUMPTION sensitivity — linear in each input; measure duplicate/UNKNOWN rates and loss probability first in a pilot',
    baseExpectedBenefitUsd: base.expectedBenefitUsd,
    baseNetBenefitUsd: base.netBenefitUsd, rows };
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
