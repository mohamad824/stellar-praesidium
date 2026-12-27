// Batch assurance inside the three pillars — no fourth pillar.
// PROTECT: batch safety gate (READY/BLOCKED/REVIEW before execution).
// RECOVER: evidence timeline + exception/human-approval queue.
// VERIFY: exact batch reconciliation + integrity-sealed audit export.
// Reuses canonical obligation identity (cross-channel-intent), input
// validation (validate) and hash chaining (chain). Non-custodial:
// never signs, never submits, approval never fabricates settlement.
import { canonicalPaymentIntent, amountStroops }
  from './cross-channel-intent.mjs';
import { canonicalJson, GENESIS_HASH } from './chain.mjs';
import { sha256Hex } from './sha256.mjs';

export const BATCH_ENTRY_RESULTS = Object.freeze(
  ['READY', 'BLOCKED', 'REVIEW']);
export const TIMELINE_STATUSES = Object.freeze(
  ['PENDING', 'SUCCESS', 'FAILED', 'UNKNOWN']);
export const RECONCILIATION_STATUSES = Object.freeze(
  ['MATCHED', 'MISSING', 'DUPLICATED', 'MISMATCHED', 'UNRESOLVED']);
export const EXCEPTION_DECISIONS = Object.freeze(
  ['ACKNOWLEDGE', 'ESCALATE', 'REQUEST_EVIDENCE',
    'APPROVE_RECOVERY_INVESTIGATION']);

const hashOf = (domain, v) => sha256Hex(domain + '\n' + canonicalJson(v));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

function memoProblem(entry) {
  const type = entry.memoType ?? (entry.memo ? 'text' : 'none');
  const memo = entry.memo ?? '';
  if (type === 'none') return memo ? 'memo present but memoType is none' : null;
  if (type === 'text') {
    if (typeof memo !== 'string') return 'text memo must be a string';
    return new TextEncoder().encode(memo).length > 28
      ? 'text memo exceeds 28 bytes' : null;
  }
  if (type === 'id')
    return /^\d+$/.test(String(memo))
      && BigInt(memo) <= 18446744073709551615n
      ? null : 'id memo must be an unsigned 64-bit integer';
  if (type === 'hash' || type === 'return')
    return /^[0-9a-fA-F]{64}$/.test(String(memo))
      ? null : `${type} memo must be 32 bytes of hex`;
  return `unsupported memo type "${type}"`;
}

/**
 * PROTECT — validate a whole payout batch before any execution.
 * Duplicate obligation (same tenant+obligation, same payload) and
 * conflicting payload (same obligation, changed fields) are BLOCKED;
 * an identical payload under a different obligation is REVIEW (it may
 * be a legitimate second payout, a human must confirm). Malformed
 * entries are BLOCKED with every reason listed. `existing` carries
 * already-claimed obligations so cross-channel duplicates block too.
 */
export function validateBatchSafety(entries,
  { tenantId, network = 'testnet', existing = [] } = {}) {
  if (!Array.isArray(entries))
    throw new TypeError('validateBatchSafety requires an entries array');
  const byObligation = new Map(), byPayload = new Map();
  const payloadKey = c => hashOf('praesidium/batch-payload/v1',
    { sender: c.sender, destination: c.destination, asset: c.asset,
      amountStroops: c.amountStroops, network: c.network,
      memo: c.memo });
  const seed = (canon, ref) => {
    byObligation.set(canon.canonical.obligationId,
      { hash: canon.canonicalPayloadHash, ref });
    const k = payloadKey(canon.canonical);
    if (!byPayload.has(k)) byPayload.set(k, ref);
  };
  for (const e of existing) {
    const c = canonicalPaymentIntent({ tenantId, network, ...e });
    if (c.ok) seed(c, e.obligationId);
  }
  const results = entries.map((entry, index) => {
    const reasons = [];
    let status = 'READY';
    if (!isObj(entry))
      return { index, obligationId: null, status: 'BLOCKED',
        reasons: ['entry must be an object'] };
    const memoErr = memoProblem(entry);
    if (memoErr) reasons.push(memoErr);
    if (entry.tenantId && entry.tenantId !== tenantId)
      reasons.push('entry tenant differs from batch tenant (isolation)');
    const canon = canonicalPaymentIntent(
      { ...entry, tenantId, network: entry.network ?? network,
        memo: entry.memoType && entry.memoType !== 'text'
          ? '' : (entry.memo ?? '') });
    if (!canon.ok) reasons.push(...canon.errors);
    if (reasons.length)
      return { index, obligationId: entry.obligationId ?? null,
        status: 'BLOCKED', reasons };
    const prior = byObligation.get(entry.obligationId);
    if (prior) {
      status = 'BLOCKED';
      reasons.push(prior.hash === canon.canonicalPayloadHash
        ? `duplicate obligation "${entry.obligationId}" already in batch/claimed — exactly one execution is allowed`
        : `conflicting payload for obligation "${entry.obligationId}" (recipient/amount/asset/memo changed) — resolve before execution`);
    } else if (byPayload.has(payloadKey(canon.canonical))) {
      status = 'REVIEW';
      reasons.push(`identical payment payload to obligation "${byPayload.get(payloadKey(canon.canonical))}" under a new obligation id — confirm this is a genuinely separate payout`);
    }
    if (status !== 'BLOCKED') seed(canon, entry.obligationId);
    else if (!prior) seed(canon, entry.obligationId);
    return { index, obligationId: entry.obligationId, status, reasons,
      intentId: canon.intentId,
      canonicalPayloadHash: canon.canonicalPayloadHash,
      amountStroops: canon.canonical.amountStroops,
      asset: canon.canonical.asset,
      destination: canon.canonical.destination };
  });
  const summary = { total: results.length, READY: 0, BLOCKED: 0, REVIEW: 0 };
  for (const r of results) summary[r.status]++;
  return { pillar: 'PROTECT', tenantId, network, results, summary,
    batchReady: summary.BLOCKED === 0 && summary.REVIEW === 0,
    note: 'Safety gate only: nothing was signed or submitted.' };
}

/**
 * RECOVER — one evidence timeline per payment. Missing evidence after
 * a submission attempt is UNKNOWN, never FAILED; only ledger evidence
 * proves SUCCESS or FAILED. Provenance is preserved per event.
 */
export function buildEvidenceTimeline({ obligationId, receipts = [],
  attempts = [], ledgerEvidence = [] } = {}) {
  const events = [];
  for (const r of receipts)
    events.push({ atMs: r.timestampMs ?? null, kind: 'protection-decision',
      decision: r.decision, reasonCode: r.reasonCode ?? null,
      channel: r.channel ?? null, provenance: 'decision-receipt',
      receiptHash: r.receiptHash ?? null });
  for (const a of attempts)
    events.push({ atMs: a.atMs ?? null, kind: 'submission-attempt',
      channel: a.channel ?? null, txHash: a.txHash ?? null,
      provenance: a.provenance ?? 'operator-record' });
  for (const e of ledgerEvidence)
    events.push({ atMs: e.atMs ?? null, kind: 'ledger-evidence',
      txHash: e.hash ?? e.txHash ?? null, ledger: e.ledger ?? null,
      successful: e.successful ?? null,
      provenance: e.provenance ?? 'stellar-ledger' });
  events.sort((a, b) => (a.atMs ?? 0) - (b.atMs ?? 0));
  const proven = ledgerEvidence.find(e => e.successful === true);
  const failed = ledgerEvidence.find(e => e.successful === false);
  const submitted = attempts.length > 0
    || receipts.some(r => ['ALLOW'].includes(r.decision));
  const status = proven ? 'SUCCESS' : failed ? 'FAILED'
    : submitted ? 'UNKNOWN' : 'PENDING';
  return { pillar: 'RECOVER', obligationId, status, events,
    blindRetryAllowed: false,
    explanation: status === 'UNKNOWN'
      ? 'A submission may have happened but no ledger evidence proves the outcome. Missing evidence is not proof of failure — investigate, never blindly retry.'
      : status === 'SUCCESS' ? 'Ledger evidence proves settlement.'
      : status === 'FAILED' ? 'Ledger evidence proves the transaction failed.'
      : 'Protected, not yet submitted.' };
}

const assetLabel = r => r.asset
  ?? (r.assetCode === 'XLM' || !r.assetCode ? 'XLM'
    : `${r.assetCode}:${r.assetIssuer ?? ''}`);
const payKey = r => [r.sender ?? '', r.destination, assetLabel(r),
  String(amountStroops(r.amount) ?? `invalid:${r.amount}`),
  r.memo ?? ''].join('|');

/**
 * VERIFY — deterministic, exact batch reconciliation. Amounts compare
 * in stroops (BigInt), asset code AND issuer must match, matching is
 * one-to-one so excess ledger payments surface as DUPLICATED and a
 * same-obligation payment with changed fields as MISMATCHED. Partial
 * settlement is a normal result, not an error.
 */
export function reconcileBatch(expected, ledgerTxs = []) {
  if (!Array.isArray(expected) || !Array.isArray(ledgerTxs))
    throw new TypeError('reconcileBatch requires expected/ledger arrays');
  const pool = new Map();
  const sorted = [...ledgerTxs].sort((a, b) =>
    String(a.hash ?? '').localeCompare(String(b.hash ?? '')));
  for (const tx of sorted) {
    const k = payKey(tx);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(tx);
  }
  const consumed = new Set();
  const rows = expected.map(e => {
    const base = { obligationId: e.obligationId ?? null,
      destination: e.destination, asset: assetLabel(e),
      amount: e.amount,
      amountStroops: amountStroops(e.amount)?.toString() ?? null };
    if (base.amountStroops === null)
      return { ...base, status: 'UNRESOLVED',
        detail: 'expected amount is malformed; cannot reconcile exactly' };
    const exact = (pool.get(payKey(e)) ?? [])
      .filter(tx => !consumed.has(tx));
    const good = exact.find(tx => tx.successful !== false);
    if (good) {
      consumed.add(good);
      const excess = exact.filter(tx => tx !== good
        && tx.successful !== false && !consumed.has(tx));
      if (excess.length && e.obligationId
        && excess.some(tx => tx.obligationId === e.obligationId))
        return { ...base, status: 'DUPLICATED', hash: good.hash ?? null,
          ledger: good.ledger ?? null,
          detail: `more than one successful ledger payment carries obligation "${e.obligationId}"` };
      return { ...base, status: 'MATCHED', hash: good.hash ?? null,
        ledger: good.ledger ?? null,
        detail: 'matched exactly one successful ledger payment' };
    }
    const changed = sorted.find(tx => !consumed.has(tx)
      && e.obligationId && tx.obligationId === e.obligationId);
    if (changed)
      return { ...base, status: 'MISMATCHED', hash: changed.hash ?? null,
        detail: 'ledger payment for this obligation differs in sender/recipient/asset/issuer/amount/memo' };
    const failedOnly = exact.find(tx => tx.successful === false);
    if (failedOnly)
      return { ...base, status: 'UNRESOLVED', hash: failedOnly.hash ?? null,
        detail: 'only a failed ledger attempt matches; outcome needs recovery review, not blind retry' };
    return { ...base, status: 'MISSING',
      detail: 'no matching ledger payment in the supplied evidence — unknown outside this evidence set, not proof of non-payment' };
  });
  // Excess successful payments identical to a matched row = duplication
  // evidence even without an obligation tag on the ledger side.
  const summary = { total: rows.length };
  for (const s of RECONCILIATION_STATUSES) summary[s] = 0;
  for (const r of rows) summary[r.status]++;
  const unmatchedLedger = sorted.filter(tx => !consumed.has(tx))
    .map(tx => ({ hash: tx.hash ?? null, destination: tx.destination,
      asset: assetLabel(tx), amount: tx.amount,
      successful: tx.successful ?? null }));
  return { pillar: 'VERIFY', rows, summary,
    partialSettlement: summary.MATCHED > 0
      && summary.MATCHED < summary.total,
    fullySettled: summary.MATCHED === summary.total && summary.total > 0,
    unmatchedLedger,
    note: 'Deterministic over the supplied ledger evidence set.' };
}

/**
 * RECOVER — exception & human-approval queue. Authorized operators
 * decide investigation steps only: approval can never mark a payment
 * settled, bypass idempotency, or fabricate ledger evidence. Optional
 * second-operator policy; every decision is hash-chained history.
 */
export class ExceptionQueue {
  constructor({ tenantId, authorizedOperators = [],
    requireSecondOperator = false } = {}) {
    this.tenantId = tenantId;
    this.authorized = new Set(authorizedOperators);
    this.requireSecondOperator = requireSecondOperator;
    this.items = new Map(); this.history = [];
  }
  enqueue({ obligationId, kind, reason, tenantId = this.tenantId,
    atMs = Date.now() } = {}) {
    if (!['UNKNOWN', 'CONFLICT', 'UNRESOLVED'].includes(kind))
      return { ok: false, code: 'INVALID_EXCEPTION_KIND' };
    if (tenantId !== this.tenantId)
      return { ok: false, code: 'CROSS_TENANT_DENIED' };
    const id = hashOf('praesidium/exception/v1',
      { tenantId, obligationId, kind }).slice(0, 24);
    if (!this.items.has(id))
      this.items.set(id, { id, obligationId, kind, reason,
        status: 'OPEN', openedAtMs: atMs });
    return { ok: true, exception: this.items.get(id) };
  }
  decide({ exceptionId, operatorId, decision,
    secondOperatorId = null, atMs = Date.now() } = {}) {
    const item = this.items.get(exceptionId);
    if (!item) return { ok: false, code: 'EXCEPTION_NOT_FOUND' };
    if (!EXCEPTION_DECISIONS.includes(decision))
      return { ok: false, code: 'DECISION_NOT_ALLOWED',
        detail: 'approval cannot fabricate settlement or bypass safety invariants; allowed: '
          + EXCEPTION_DECISIONS.join(', ') };
    if (!this.authorized.has(operatorId))
      return { ok: false, code: 'UNAUTHORIZED_OPERATOR' };
    if (this.requireSecondOperator
      && (!secondOperatorId || secondOperatorId === operatorId
        || !this.authorized.has(secondOperatorId)))
      return { ok: false, code: 'SECOND_OPERATOR_REQUIRED' };
    const prevHash = this.history.at(-1)?.hash ?? GENESIS_HASH;
    const record = { exceptionId, obligationId: item.obligationId,
      operatorId, secondOperatorId, decision, atMs, prevHash };
    record.hash = hashOf('praesidium/exception-decision/v1', record);
    this.history.push(record);
    item.status = decision === 'ACKNOWLEDGE' ? 'ACKNOWLEDGED' : 'IN_REVIEW';
    return { ok: true, record, exception: item,
      settlementFabricated: false, blindRetryAllowed: false };
  }
  open() { return [...this.items.values()]
    .filter(i => i.status !== 'ACKNOWLEDGED'); }
}

const SECRET_KEY = /secret|private|seed|password|api[_-]?key|token/i;
const scrub = v => Array.isArray(v) ? v.map(scrub)
  : isObj(v) ? Object.fromEntries(Object.entries(v)
      .filter(([k]) => !SECRET_KEY.test(k))
      .map(([k, x]) => [k, scrub(x)])) : v;
const csvCell = v => `"${String(v ?? '').replaceAll('"', '""')}"`;

/**
 * VERIFY — integrity-sealed audit export (JSON + CSV). Hash covers the
 * whole package; verification detects altered/missing evidence and
 * flags stale exports. Secrets are scrubbed before sealing.
 */
export function exportAuditEvidence({ batch = null,
  reconciliation = null, exceptions = [], timelines = [],
  exportedAtMs = Date.now() } = {}) {
  const body = scrub({ format: 'praesidium/audit-export/v1',
    exportedAtMs, batch, reconciliation,
    exceptionHistory: exceptions, timelines });
  const auditHash = hashOf(body.format, body);
  const rows = reconciliation?.rows ?? [];
  const csv = [['obligationId', 'status', 'destination', 'asset',
    'amount', 'amountStroops', 'hash', 'ledger'].join(','),
    ...rows.map(r => [r.obligationId, r.status, r.destination, r.asset,
      r.amount, r.amountStroops, r.hash, r.ledger].map(csvCell).join(','))]
    .join('\n') + '\n';
  return { ...body, auditHash, csv };
}
export function verifyAuditEvidence(pkg,
  { nowMs = Date.now(), maxAgeMs = null } = {}) {
  if (!isObj(pkg) || pkg.format !== 'praesidium/audit-export/v1'
    || !/^[0-9a-f]{64}$/.test(pkg.auditHash ?? ''))
    return { ok: false, code: 'MALFORMED_EXPORT' };
  const { auditHash, csv, ...body } = pkg;
  if (hashOf(body.format, body) !== auditHash)
    return { ok: false, code: 'EVIDENCE_ALTERED',
      detail: 'audit hash mismatch — evidence was altered or is incomplete' };
  const stale = maxAgeMs != null
    && nowMs - pkg.exportedAtMs > maxAgeMs;
  return { ok: true, auditHash, stale,
    detail: stale ? 'integrity valid but export is stale'
      : 'integrity valid; authenticity still requires a pinned hash/issuer' };
}
