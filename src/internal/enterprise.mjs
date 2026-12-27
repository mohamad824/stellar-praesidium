// Enterprise readiness controls that actually function (27 Dec 2026):
// role-based access and evidence retention policy. These complement the existing REST tenant/API-key auth
// (src/rest.mjs) and signed operator approvals (src/operator-auth.mjs);
// they do not replace them and claim no compliance certification.
//
// Fail-closed rules:
//   * Unknown role or unknown action is denied, never defaulted open.
//   * Retention never deletes UNKNOWN/unresolved evidence or records
//     under legal hold, whatever the configured period says.
//   * Webhook signing already functions in src/operator.mjs
//     (HMAC + replay window); it is referenced, not duplicated here.
// No custody, no signing keys for payments, nothing submitted.
export const ENTERPRISE_ROLES = Object.freeze(['viewer', 'operator', 'admin']);
export const ENTERPRISE_ACTIONS = Object.freeze([
  'evidence:read', 'obligation:read', 'obligation:create',
  'attempt:authorize', 'recovery:investigate', 'recovery:approve-retry',
  'policy:change', 'retention:change', 'access:manage', 'audit:export',
]);
const GRANTS = Object.freeze({
  viewer: Object.freeze(['evidence:read', 'obligation:read']),
  operator: Object.freeze(['evidence:read', 'obligation:read',
    'obligation:create', 'attempt:authorize', 'recovery:investigate',
    'audit:export']),
  admin: ENTERPRISE_ACTIONS,
});

/** RBAC check. Separation of duties: an operator can investigate
 *  UNKNOWN but only an admin can approve a retry or change policy,
 *  retention, or access. Unknown role/action => denied. */
export function authorizeEnterpriseAction(role, action) {
  if (!ENTERPRISE_ROLES.includes(role))
    return { allowed: false, code: 'UNKNOWN_ROLE',
      reason: `role "${role}" is not recognised; denied fail-closed` };
  if (!ENTERPRISE_ACTIONS.includes(action))
    return { allowed: false, code: 'UNKNOWN_ACTION',
      reason: `action "${action}" is not recognised; denied fail-closed` };
  const allowed = GRANTS[role].includes(action);
  return { allowed, code: allowed ? 'ALLOWED' : 'FORBIDDEN',
    reason: allowed ? `${role} may ${action}`
      : `${role} may not ${action} (separation of duties)` };
}

/** Retention decision for one evidence record. Configurable period,
 *  hard floors: unresolved (UNKNOWN/HOLD/CONFLICT) and legal-hold
 *  records are always kept; settled/failed records are kept until
 *  createdAt + retentionDays. Returns a decision, deletes nothing. */
export function retentionDecision(record = {}, policy = {},
  nowMs = Date.now()) {
  const retentionDays = policy.retentionDays;
  if (!Number.isFinite(retentionDays) || retentionDays < 0)
    throw new RangeError('retentionDays must be a finite number >= 0');
  const status = String(record.status ?? '').toUpperCase();
  if (record.legalHold === true)
    return { keep: true, code: 'LEGAL_HOLD',
      reason: 'legal hold overrides the retention period' };
  if (['UNKNOWN', 'HOLD', 'CONFLICT', 'SUBMITTED', 'CLAIMED']
      .includes(status) || status === '')
    return { keep: true, code: 'UNRESOLVED_EVIDENCE',
      reason: `status ${status || '(missing)'} is unresolved; evidence `
        + 'is kept until the outcome is proven, whatever the period' };
  const createdAtMs = record.createdAtMs
    ?? (record.createdAt ? Date.parse(record.createdAt) : NaN);
  if (!Number.isFinite(createdAtMs))
    return { keep: true, code: 'MISSING_TIMESTAMP',
      reason: 'no creation timestamp; kept fail-closed' };
  const deleteAfterMs = createdAtMs + retentionDays * 86400000;
  return nowMs >= deleteAfterMs
    ? { keep: false, code: 'RETENTION_EXPIRED',
        reason: `resolved ${status} record past ${retentionDays}-day `
          + 'retention; eligible for deletion by the operator',
        deleteAfterMs }
    : { keep: true, code: 'WITHIN_RETENTION',
        reason: `resolved ${status} record inside ${retentionDays}-day `
          + 'retention', deleteAfterMs };
}

export function applyRetentionPolicy(records = [], policy = {},
  nowMs = Date.now()) {
  const decisions = records.map(r => ({ id: r.id ?? null,
    ...retentionDecision(r, policy, nowMs) }));
  return { classification: 'Retention decisions only — Praesidium '
      + 'deletes nothing itself; the operator executes deletion',
    keep: decisions.filter(d => d.keep).length,
    eligibleForDeletion: decisions.filter(d => !d.keep).length,
    decisions };
}

/** Honest enterprise readiness summary: what functions today vs what
 *  is not claimed. Used by docs/dashboard so offers match reality. */
export const ENTERPRISE_READINESS = Object.freeze({
  functioning: Object.freeze([
    'REST tenant/API-key authentication, fail-closed (src/rest.mjs)',
    'Role-based access with separation of duties (src/enterprise.mjs)',
    'Signed operator policy/approvals, replay registry (src/operator-auth.mjs)',
    'Evidence retention policy with unresolved/legal-hold floors (src/enterprise.mjs)',
    'HMAC-signed webhooks with replay window (src/operator.mjs signWebhookPayload/verifyWebhookSignature/deliverWebhook)',
    'PostgreSQL multi-instance coordination (src/obligation-store.mjs)',
    'JSON/CSV audit exports, evidence passport (src/commercial.mjs, src/obligation.mjs)',
  ]),
  notClaimed: Object.freeze([
    'No SSO/SAML, no SCIM provisioning',
    'No compliance certification (SOC 2 / ISO / legal)',
    'No production HA or SLA — hypotheses only',
    'No customer, pilot, or willingness-to-pay measured (pilot 0)',
  ]),
});
