// Batch assurance inside the three pillars — no fourth pillar.
// PROTECT: batch safety gate (READY/BLOCKED/REVIEW before execution).
// RECOVER: evidence timeline + exception/human-approval queue.
// VERIFY: exact batch reconciliation + integrity-sealed audit export.
// Reuses canonical obligation identity (cross-channel-intent), input
// validation (validate) and hash chaining (chain). Non-custodial:
// never signs, never submits, approval never fabricates settlement.
import { canonicalPaymentIntent, amountStroops, normalizeMemo }
  from './cross-channel-intent.mjs';
import { canonicalJson, GENESIS_HASH } from './chain.mjs';
import { sha256Hex } from './sha256.mjs';
import { ledgerMemo } from './engines/settlement-evidence.mjs';
import { withTransaction, serializeOnClient }
  from './stores/postgres-store.mjs';
import { brandCapability } from './capability.mjs';
import { attachPoolErrorHandler } from './observability.mjs';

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
  const payloadKey = c => hashOf('praesidium/batch-payload/v2',
    { sender: c.sender, destination: c.destination, asset: c.asset,
      amountStroops: c.amountStroops, network: c.network,
      memo: c.memo, memoType: c.memoType });
  const seed = (canon, ref) => {
    // First claim wins: a later row never overwrites the obligation
    // or payload already seeded for this tenant.
    if (!byObligation.has(canon.canonical.obligationId))
      byObligation.set(canon.canonical.obligationId,
        { hash: canon.canonicalPayloadHash, ref });
    const k = payloadKey(canon.canonical);
    if (!byPayload.has(k)) byPayload.set(k, ref);
  };
  for (const e of existing) {
    // Tenant isolation: an existing obligation explicitly belonging
    // to another tenant is not this batch's claim — it must neither
    // block nor overwrite this tenant's obligations. Only an
    // explicit same-tenant (or tenantless, caller-scoped) existing
    // obligation seeds the gate, under the batch tenant.
    if (!isObj(e) || (e.tenantId && e.tenantId !== tenantId)) continue;
    const c = canonicalPaymentIntent(
      { ...e, tenantId, network: e.network ?? network });
    if (c.ok) seed(c, e.obligationId);
  }
  const results = entries.map((entry, index) => {
    const reasons = [];
    let status = 'READY';
    if (!isObj(entry))
      return { index, obligationId: null, status: 'BLOCKED',
        reasons: ['entry must be an object'] };
    if (entry.tenantId && entry.tenantId !== tenantId)
      reasons.push('entry tenant differs from batch tenant (isolation)');
    // Canonical identity binds memo type+value, so an id/hash/return
    // memo change is a CONFLICT and an identical typed memo under a
    // new obligation is REVIEW — never silently the same payload.
    const canon = canonicalPaymentIntent(
      { ...entry, tenantId, network: entry.network ?? network });
    if (!canon.ok) reasons.push(...canon.errors);
    if (reasons.length)
      return { index, obligationId: entry.obligationId ?? null,
        status: 'BLOCKED', reasons };
    const prior = byObligation.get(entry.obligationId);
    if (prior) {
      status = 'BLOCKED';
      reasons.push(prior.hash === canon.canonicalPayloadHash
        ? `duplicate obligation "${entry.obligationId}" already in batch/claimed — at most one execution per tenant + obligation through this gate/store is allowed`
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
  attempts = [], ledgerEvidence = [], expected = null,
  network = null } = {}) {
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
  // Only ledger-bound evidence counts: a bare successful flag with no
  // transaction hash and ledger sequence proves nothing (a similar
  // transaction must never settle this obligation by assertion).
  const bound = e => typeof (e.hash ?? e.txHash) === 'string'
    && /^[0-9a-fA-F]{64}$/.test(e.hash ?? e.txHash)
    && Number.isSafeInteger(e.ledger) && e.ledger > 0;
  // SUCCESS/FAILED require the evidence to belong to THIS
  // obligation: hash among the recorded attempts (when attempts
  // carry hashes), network matching the expected network (when
  // either side asserts one), and terms matching `expected` (when
  // supplied). Unrelated/mismatched evidence is UNKNOWN, never
  // SUCCESS. Hash+ledger are always required (bound above).
  const attemptHashSet = new Set(attempts
    .map(a => String(a.txHash ?? a.hash ?? '').toLowerCase())
    .filter(h => /^[0-9a-f]{64}$/.test(h)));
  const normNet = n => n === 'Public Global Stellar Network ; September 2015'
    ? 'public' : n === 'Test SDF Network ; September 2015'
    ? 'testnet' : n ?? null;
  const expectedNetwork = normNet(expected?.network ?? network);
  const termsOk = e => {
    if (!expected) return true;
    const amt = amountStroops(e.amount);
    return senderOf(e) === senderOf(expected)
      && destinationOf(e) === destinationOf(expected)
      && assetLabel(e) === assetLabel(expected)
      && amt !== null && amt === amountStroops(expected.amount)
      && memoKey(e, true) === memoKey(expected);
  };
  const belongs = e => bound(e)
    && (attemptHashSet.size === 0
      || attemptHashSet.has(String(e.hash ?? e.txHash).toLowerCase()))
    && (expectedNetwork == null && e.network == null
      || (expectedNetwork != null && normNet(e.network) === expectedNetwork))
    && termsOk(e);
  const proven = ledgerEvidence.find(e => e.successful === true && belongs(e));
  const failed = ledgerEvidence.find(e => e.successful === false && belongs(e));
  // Contradiction is per-transaction: the SAME hash proven both
  // successful and failed. Distinct hashes are sequential attempts
  // — a proven failure followed by a proven success is ordinary
  // recovery, and a later failed duplicate attempt does not unsettle
  // a proven settlement.
  const byHash = new Map();
  for (const e of ledgerEvidence) {
    if (!bound(e) || typeof e.successful !== 'boolean') continue;
    const h = String(e.hash ?? e.txHash).toLowerCase();
    byHash.set(h, (byHash.get(h) ?? new Set()).add(e.successful));
  }
  const attemptHashes = new Set(attempts
    .map(a => String(a.txHash ?? a.hash ?? '').toLowerCase())
    .filter(h => /^[0-9a-f]{64}$/.test(h)));
  const explained = proven && failed
    && [...byHash.keys()].every(h => attemptHashes.has(h));
  const contradictory = [...byHash.values()].some(v => v.size > 1)
    || Boolean(proven && failed && !explained);
  const submitted = attempts.length > 0
    || receipts.some(r => ['ALLOW'].includes(r.decision));
  // Contradictory ledger evidence is UNKNOWN, never silently SUCCESS:
  // an operator must reconcile which transaction is this obligation's.
  const status = contradictory ? 'UNKNOWN'
    : proven ? 'SUCCESS' : failed ? 'FAILED'
    : submitted ? 'UNKNOWN' : 'PENDING';
  return { pillar: 'RECOVER', obligationId, status, events,
    blindRetryAllowed: false, contradictory,
    explanation: contradictory
      ? 'Ledger evidence contradicts itself (the same transaction is proven both successful and failed). Treat the outcome as UNKNOWN and investigate — never blindly retry.'
      : status === 'UNKNOWN'
      ? 'A submission may have happened but no ledger evidence proves the outcome. Missing evidence is not proof of failure — investigate, never blindly retry.'
      : status === 'SUCCESS' ? 'Ledger evidence proves settlement.'
      : status === 'FAILED' ? 'Ledger evidence proves the transaction failed.'
      : 'Protected, not yet submitted.' };
}

const assetLabel = r => r.asset
  ?? (r.assetType === 'native' || r.asset_type === 'native' ? 'XLM'
    : (r.assetCode ?? r.asset_code)
      ? `${r.assetCode ?? r.asset_code}:${r.assetIssuer ?? r.asset_issuer ?? ''}`
      : 'XLM');
const senderOf = r => r.from_muxed ?? r.sender ?? r.sourceAccount
  ?? r.source_account ?? r.source ?? r.from ?? '';
const destinationOf = r => r.to_muxed ?? r.destination ?? r.to
  ?? r.recipient ?? '';
// Full payment-attribute key: sender, destination (muxed string and
// any separate muxed id), asset code+issuer, exact stroops, and memo
// type+value. Ledger rows are normalized through ledgerMemo so a
// Horizon base64 hash memo matches the canonical hex form; expected
// rows through normalizeMemo. obligationId is deliberately NOT part
// of the key: real Stellar transactions do not carry Praesidium's
// internal obligation id, so duplicate detection must work from
// ledger attributes alone.
const memoKey = (r, fromLedger) => {
  const m = fromLedger ? ledgerMemo(r) : normalizeMemo(r);
  return m.ok ? `${m.memoType}:${m.memo}` : `invalid:${r.memoType ?? r.memo_type ?? ''}:${r.memo ?? ''}`;
};
// Length-prefixed field serialization: a plain delimiter join is
// ambiguous when a field itself contains the delimiter (memo text,
// asset labels), so shifting a delimiter across a field boundary
// could collide two different payments into one key. Prefixing
// every field with its length makes the encoding injective.
const lengthPrefixed = fields => fields
  .map(f => { const s = String(f ?? ''); return `${s.length}:${s}`; })
  .join('');
const payKey = (r, fromLedger = false) => lengthPrefixed([senderOf(r),
  destinationOf(r), r.destinationMuxedId ?? r.muxedId ?? r.muxed_id ?? '',
  assetLabel(r),
  String(amountStroops(r.amount) ?? `invalid:${r.amount}`),
  memoKey(r, fromLedger)]);

/**
 * VERIFY — deterministic, exact batch reconciliation. Amounts compare
 * in stroops (BigInt), asset code AND issuer must match, memo type
 * AND value must match. Matching is one-to-one over the full payment
 * attributes: after every expected obligation is matched, any excess
 * successful ledger payment identical in all attributes is a
 * DUPLICATED payout — detected from ledger evidence alone, without
 * requiring an internal obligationId on the ledger transaction
 * (real Stellar transactions do not carry one). Two identical
 * expected obligations matched by two identical ledger payments are
 * both MATCHED (legitimate recurring payouts); only the excess
 * beyond the expected count is duplication. Only an explicit
 * successful === true is settlement evidence: a missing, null, or
 * non-boolean successful flag is unknown outcome evidence and makes
 * the row UNRESOLVED, never MATCHED or DUPLICATED. The same ledger hash
 * listed twice is duplicate evidence, not a duplicate payment, and
 * is de-duplicated before matching. A remaining ledger payment that
 * nearly matches an unmatched obligation (same sender/destination/
 * memo, asset or amount changed) is MISMATCHED. Partial settlement
 * is a normal result, not an error.
 */
const normNetwork = n => n === 'Public Global Stellar Network ; September 2015'
  ? 'public' : n === 'Test SDF Network ; September 2015'
  ? 'testnet' : n ?? null;
// MATCHED/DUPLICATED require a bound ledger identity: valid hash,
// positive ledger, network agreement (when either side asserts a
// network, both must assert the same one), and the expected hash
// when the expected row carries one. Terms equality is the payKey.
const ledgerBound = (tx, e) => typeof tx.hash === 'string'
  && /^[0-9a-fA-F]{64}$/.test(tx.hash)
  && Number.isSafeInteger(tx.ledger) && tx.ledger > 0
  && (normNetwork(e?.network) == null && normNetwork(tx.network) == null
    || (normNetwork(e?.network) != null
      && normNetwork(tx.network) === normNetwork(e.network)))
  && ((e?.hash ?? e?.txHash) == null
    || String(tx.hash).toLowerCase()
      === String(e.hash ?? e.txHash).toLowerCase());

export function reconcileBatch(expected, ledgerTxs = []) {
  if (!Array.isArray(expected) || !Array.isArray(ledgerTxs))
    throw new TypeError('reconcileBatch requires expected/ledger arrays');
  // Dedupe duplicate EVIDENCE rows only: same hash AND same operation
  // identity. One Stellar transaction can carry several payment
  // operations — two identical operations under one hash are a real
  // double-pay, never duplicate evidence.
  const seenEvidence = new Set();
  const sorted = [...ledgerTxs]
    .sort((a, b) => String(a.hash ?? '').localeCompare(String(b.hash ?? '')))
    .filter(tx => {
      if (!tx.hash) return true;
      const opId = tx.operationIndex ?? tx.operation_index
        ?? tx.operationId ?? tx.operation_id ?? tx.id ?? '';
      const h = `${String(tx.hash).toLowerCase()}#${opId}`;
      if (seenEvidence.has(h)) return false;
      seenEvidence.add(h); return true;
    });
  const pool = new Map();
  for (const tx of sorted) {
    const k = payKey(tx, true);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(tx);
  }
  const consumed = new Set();
  const rows = expected.map(e => ({ obligationId: e.obligationId ?? null,
    destination: destinationOf(e), asset: assetLabel(e),
    amount: e.amount,
    amountStroops: amountStroops(e.amount)?.toString() ?? null,
    status: null, hash: null, ledger: null, detail: null, _key: payKey(e) }));
  // Pass 1: exact one-to-one matching for every expected obligation.
  rows.forEach((row, i) => {
    if (row.amountStroops === null) {
      row.status = 'UNRESOLVED';
      row.detail = 'expected amount is malformed; cannot reconcile exactly';
      return;
    }
    // Empty identity matches empty identity: an expected row (or
    // ledger row) without sender/destination previously MATCHED on
    // amount alone. Identity fields are mandatory for a match.
    if (!senderOf(expected[i]) || !destinationOf(expected[i])) {
      row.status = 'UNRESOLVED';
      row.detail = 'expected row lacks sender/destination identity; '
        + 'amount alone never proves settlement';
      return;
    }
    const good = (pool.get(row._key) ?? [])
      .find(tx => !consumed.has(tx) && tx.successful === true
        && senderOf(tx) && destinationOf(tx)
        && ledgerBound(tx, expected[i]));
    if (good) {
      consumed.add(good);
      row.status = 'MATCHED'; row.hash = good.hash ?? null;
      row.ledger = good.ledger ?? null;
      row.detail = 'matched exactly one successful ledger payment';
    }
    void i;
  });
  // Pass 2: excess successful ledger payments identical in every
  // attribute to a matched obligation = duplicate payout, whether
  // or not the ledger rows carry an obligationId. Attributed to the
  // last matched row with that attribute key (deterministic), and
  // consumed so the excess is reported as duplication evidence on
  // the row, not buried in unmatchedLedger.
  const lastMatchedByKey = new Map();
  for (const row of rows)
    if (row.status === 'MATCHED') lastMatchedByKey.set(row._key, row);
  for (const [key, row] of lastMatchedByKey) {
    const excess = (pool.get(key) ?? [])
      .filter(tx => !consumed.has(tx) && tx.successful === true
        && ledgerBound(tx, expected[rows.indexOf(row)]));
    if (!excess.length) continue;
    for (const tx of excess) consumed.add(tx);
    row.status = 'DUPLICATED';
    row.duplicateHashes = excess.map(tx => tx.hash ?? null);
    row.duplicateLedgers = excess.map(tx => tx.ledger ?? null);
    row.excessCount = excess.length;
    row.detail = `${excess.length + 1} successful ledger payments match `
      + 'this obligation in sender, recipient, asset, issuer, exact '
      + 'amount and memo type+value; only one was expected — '
      + 'duplicate payout evidence from ledger attributes alone';
  }
  // Pass 3: unknown-status / mismatch / failed-only / missing.
  // Only successful === true (pass 1/2) proves settlement and only
  // successful === false proves failure. A missing, null, or
  // non-boolean flag is unknown evidence: the row is UNRESOLVED,
  // never MATCHED, DUPLICATED, or MISMATCHED on that evidence.
  const unknownStatus = tx => tx.successful !== true
    && tx.successful !== false;
  rows.forEach((row, i) => {
    if (row.status) return;
    const e = expected[i];
    const exactUnbound = (pool.get(row._key) ?? [])
      .find(tx => !consumed.has(tx) && tx.successful === true
        && !ledgerBound(tx, e));
    if (exactUnbound) {
      consumed.add(exactUnbound);
      row.status = 'UNRESOLVED'; row.hash = exactUnbound.hash ?? null;
      row.ledger = exactUnbound.ledger ?? null;
      row.detail = 'a ledger payment matches every term but lacks a '
        + 'bound hash/ledger/network identity; settlement is '
        + 'unproven — investigate, never blindly retry';
      return;
    }
    const exactUnknown = (pool.get(row._key) ?? [])
      .find(tx => !consumed.has(tx) && unknownStatus(tx));
    if (exactUnknown) {
      consumed.add(exactUnknown);
      row.status = 'UNRESOLVED'; row.hash = exactUnknown.hash ?? null;
      row.ledger = exactUnknown.ledger ?? null;
      row.detail = 'a ledger payment matches every attribute but its '
        + 'successful flag is missing or not a boolean; settlement is '
        + 'unproven — investigate, never blindly retry';
      return;
    }
    const tagged = sorted.find(tx => !consumed.has(tx)
      && e.obligationId && tx.obligationId === e.obligationId);
    const nearMatch = tx => senderOf(tx) && senderOf(tx) === senderOf(e)
      && destinationOf(tx) === destinationOf(e)
      && memoKey(tx, true) === memoKey(e)
      && (assetLabel(tx) === assetLabel(e)
        || amountStroops(tx.amount)?.toString() === row.amountStroops);
    const near = (tagged?.successful === true ? tagged : null)
      ?? sorted.find(tx => !consumed.has(tx)
        && tx.successful === true && nearMatch(tx));
    if (near) {
      consumed.add(near);
      row.status = 'MISMATCHED'; row.hash = near.hash ?? null;
      row.ledger = near.ledger ?? null;
      row.detail = 'ledger payment to this recipient from this sender '
        + 'with this memo differs in asset/issuer or exact amount';
      return;
    }
    // A near unknown-status payment that exactly matches a later
    // unresolved row belongs to that row, not to this one.
    const exactForOther = tx => rows.some((r, j) => j !== i
      && !r.status && r._key === payKey(tx, true));
    const nearUnknown = (tagged && unknownStatus(tagged) ? tagged : null)
      ?? sorted.find(tx => !consumed.has(tx)
        && unknownStatus(tx) && nearMatch(tx) && !exactForOther(tx));
    if (nearUnknown) {
      consumed.add(nearUnknown);
      row.status = 'UNRESOLVED'; row.hash = nearUnknown.hash ?? null;
      row.ledger = nearUnknown.ledger ?? null;
      row.detail = 'a possibly related ledger payment has no boolean '
        + 'successful flag; neither settlement nor mismatch is proven '
        + '— investigate, never blindly retry';
      return;
    }
    const failedOnly = (pool.get(row._key) ?? [])
      .find(tx => !consumed.has(tx) && tx.successful === false)
      ?? (tagged?.successful === false ? tagged : null);
    if (failedOnly) {
      row.status = 'UNRESOLVED'; row.hash = failedOnly.hash ?? null;
      row.ledger = failedOnly.ledger ?? null;
      row.detail = 'only a failed ledger attempt matches; outcome needs recovery review, not blind retry';
      return;
    }
    row.status = 'MISSING';
    row.detail = 'no matching ledger payment in the supplied evidence — unknown outside this evidence set, not proof of non-payment';
  });
  for (const row of rows) delete row._key;
  const summary = { total: rows.length };
  for (const st of RECONCILIATION_STATUSES) summary[st] = 0;
  for (const r of rows) summary[r.status]++;
  const unmatchedLedger = sorted.filter(tx => !consumed.has(tx))
    .map(tx => ({ hash: tx.hash ?? null,
      destination: destinationOf(tx), asset: assetLabel(tx),
      amount: tx.amount, successful: tx.successful ?? null }));
  return { pillar: 'VERIFY', rows, summary,
    partialSettlement: summary.MATCHED > 0
      && summary.MATCHED < summary.total,
    fullySettled: summary.MATCHED === summary.total && summary.total > 0,
    unmatchedLedger,
    note: 'Deterministic over the supplied ledger evidence set. '
      + 'Duplicate detection uses full ledger payment attributes; '
      + 'no internal obligationId on the ledger transaction is required.' };
}

const exceptionIdOf = (tenantId, obligationId, kind) =>
  hashOf('praesidium/exception/v1', { tenantId, obligationId, kind })
    .slice(0, 24);

// Explicit exception state machine, shared by both queues:
//   OPEN / IN_REVIEW --ACKNOWLEDGE--> ACKNOWLEDGED
//   OPEN / IN_REVIEW --other-------> IN_REVIEW
//   ACKNOWLEDGED     --ACKNOWLEDGE--> rejected (no repeat, no
//                                     duplicate history record)
//   ACKNOWLEDGED     --other-------> IN_REVIEW (valid reopen: new
//                                     evidence/escalation resumes
//                                     investigation; settlement is
//                                     still never fabricated)
export const EXCEPTION_STATUSES = Object.freeze(
  ['OPEN', 'IN_REVIEW', 'ACKNOWLEDGED']);
const exceptionTransition = (from, decision) => {
  if (!EXCEPTION_STATUSES.includes(from))
    return { ok: false, code: 'INVALID_TRANSITION',
      detail: `unknown exception status "${from}"` };
  if (from === 'ACKNOWLEDGED' && decision === 'ACKNOWLEDGE')
    return { ok: false, code: 'ALREADY_ACKNOWLEDGED',
      detail: 'exception is already ACKNOWLEDGED; repeating '
        + 'ACKNOWLEDGE appends no history — use ESCALATE, '
        + 'REQUEST_EVIDENCE, or APPROVE_RECOVERY_INVESTIGATION '
        + 'to reopen it' };
  return { ok: true, from,
    to: decision === 'ACKNOWLEDGE' ? 'ACKNOWLEDGED' : 'IN_REVIEW',
    reopened: from === 'ACKNOWLEDGED' };
};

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
    const id = exceptionIdOf(tenantId, obligationId, kind);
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
    const transition = exceptionTransition(item.status, decision);
    if (!transition.ok) return transition;
    const prevHash = this.history.at(-1)?.hash ?? GENESIS_HASH;
    const record = { exceptionId, obligationId: item.obligationId,
      operatorId, secondOperatorId, decision, atMs, prevHash };
    record.hash = hashOf('praesidium/exception-decision/v1', record);
    this.history.push(record);
    item.status = transition.to;
    return { ok: true, record, exception: item, transition,
      settlementFabricated: false, blindRetryAllowed: false };
  }
  open() { return [...this.items.values()]
    .filter(i => i.status !== 'ACKNOWLEDGED'); }
}

export const POSTGRES_EXCEPTION_QUEUE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS praesidium_exception_queue (
  tenant_id TEXT NOT NULL,
  exception_id TEXT NOT NULL,
  obligation_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('UNKNOWN','CONFLICT','UNRESOLVED')),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  opened_at_ms BIGINT NOT NULL,
  updated_at_ms BIGINT NOT NULL,
  PRIMARY KEY (tenant_id, exception_id),
  UNIQUE (tenant_id, obligation_id, kind)
);
CREATE TABLE IF NOT EXISTS praesidium_exception_history (
  tenant_id TEXT NOT NULL,
  seq BIGINT NOT NULL,
  exception_id TEXT NOT NULL,
  obligation_id TEXT NOT NULL,
  operator_id TEXT NOT NULL,
  second_operator_id TEXT,
  decision TEXT NOT NULL,
  at_ms BIGINT NOT NULL,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (tenant_id, seq),
  UNIQUE (tenant_id, hash),
  UNIQUE (tenant_id, prev_hash)
);`;

const exceptionRow = r => r && ({ id: r.exception_id,
  tenantId: r.tenant_id, obligationId: r.obligation_id, kind: r.kind,
  reason: r.reason, status: r.status,
  openedAtMs: Number(r.opened_at_ms),
  updatedAtMs: Number(r.updated_at_ms) });
const historyRow = r => ({ seq: Number(r.seq),
  exceptionId: r.exception_id, obligationId: r.obligation_id,
  operatorId: r.operator_id, secondOperatorId: r.second_operator_id,
  decision: r.decision, atMs: Number(r.at_ms),
  prevHash: r.prev_hash, hash: r.hash });

/**
 * RECOVER — PostgreSQL-backed exception & human-approval queue.
 * Same semantics as the in-memory ExceptionQueue (authorized
 * operators, optional second operator, decisions are investigation
 * steps only and can never fabricate settlement), but state is
 * durable and shared: enqueue is insert-or-ignore on
 * UNIQUE(tenant, obligation, kind), and every decision runs in one
 * transaction under a per-tenant advisory lock that appends the
 * hash-chained history record and updates the exception status
 * atomically — concurrent instances cannot fork the chain or lose
 * a decision, and a restart (new instance, same database) sees the
 * same queue and history. Every query is tenant-scoped; another
 * tenant's exceptions are invisible and undecidable here. Honest
 * limit: one PostgreSQL server (or an HA pair the operator runs);
 * DB credentials are inside the trust boundary; not production-HA
 * proof. The in-memory ExceptionQueue remains single-process only.
 */
export class PostgresExceptionQueue {
  constructor(client, { tenantId, authorizedOperators = [],
    requireSecondOperator = false, logger = null } = {}) {
    if (!client?.query)
      throw new TypeError('PostgresExceptionQueue requires a pg Pool/Client');
    if (typeof tenantId !== 'string' || !tenantId)
      throw new TypeError('PostgresExceptionQueue requires a tenantId');
    this.client = client;
    this.tenantId = tenantId;
    this.authorized = new Set(authorizedOperators);
    this.requireSecondOperator = requireSecondOperator;
    brandCapability(this, { persistent: true, shared: true,
      durable: true, async: true, scope: 'postgres-shared' });
    attachPoolErrorHandler(client, logger);
  }
  async init() {
    await withTransaction(this.client, async q => {
      await q('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        ['praesidium_exception_queue_schema']);
      await q(POSTGRES_EXCEPTION_QUEUE_SCHEMA_SQL);
    });
    return this;
  }
  async enqueue({ obligationId, kind, reason,
    tenantId = this.tenantId, atMs = Date.now() } = {}) {
    if (!['UNKNOWN', 'CONFLICT', 'UNRESOLVED'].includes(kind))
      return { ok: false, code: 'INVALID_EXCEPTION_KIND' };
    if (tenantId !== this.tenantId)
      return { ok: false, code: 'CROSS_TENANT_DENIED' };
    if (typeof obligationId !== 'string' || !obligationId)
      return { ok: false, code: 'INVALID_OBLIGATION' };
    const id = exceptionIdOf(this.tenantId, obligationId, kind);
    const { rows } = await serializeOnClient(this.client, () =>
      this.client.query(
        `INSERT INTO praesidium_exception_queue
           (tenant_id, exception_id, obligation_id, kind, reason,
            status, opened_at_ms, updated_at_ms)
         VALUES ($1,$2,$3,$4,$5,'OPEN',$6,$6)
         ON CONFLICT (tenant_id, obligation_id, kind) DO NOTHING
         RETURNING *`,
        [this.tenantId, id, obligationId, kind, reason ?? null, atMs]));
    if (rows.length) return { ok: true, exception: exceptionRow(rows[0]) };
    const existing = await this.get(id);
    return { ok: true, exception: existing, alreadyQueued: true };
  }
  async get(exceptionId) {
    const { rows } = await serializeOnClient(this.client, () =>
      this.client.query(
        `SELECT * FROM praesidium_exception_queue
          WHERE tenant_id=$1 AND exception_id=$2`,
        [this.tenantId, exceptionId]));
    return rows.length ? exceptionRow(rows[0]) : null;
  }
  async decide({ exceptionId, operatorId, decision,
    secondOperatorId = null, atMs = Date.now() } = {}) {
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
    return withTransaction(this.client, async q => {
      await q('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`praesidium_exception_queue:${this.tenantId}`]);
      const { rows } = await q(
        `SELECT * FROM praesidium_exception_queue
          WHERE tenant_id=$1 AND exception_id=$2 FOR UPDATE`,
        [this.tenantId, exceptionId]);
      if (!rows.length)
        return { ok: false, code: 'EXCEPTION_NOT_FOUND' };
      const item = exceptionRow(rows[0]);
      const transition = exceptionTransition(item.status, decision);
      if (!transition.ok) return transition;
      const last = await q(
        `SELECT seq, hash FROM praesidium_exception_history
          WHERE tenant_id=$1 ORDER BY seq DESC LIMIT 1`,
        [this.tenantId]);
      const seq = last.rows.length ? Number(last.rows[0].seq) + 1 : 0;
      const prevHash = last.rows.length ? last.rows[0].hash : GENESIS_HASH;
      const record = { exceptionId, obligationId: item.obligationId,
        operatorId, secondOperatorId, decision, atMs, prevHash };
      record.hash = hashOf('praesidium/exception-decision/v1', record);
      await q(
        `INSERT INTO praesidium_exception_history
           (tenant_id, seq, exception_id, obligation_id, operator_id,
            second_operator_id, decision, at_ms, prev_hash, hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [this.tenantId, seq, exceptionId, item.obligationId, operatorId,
          secondOperatorId, decision, atMs, prevHash, record.hash]);
      const upd = await q(
        `UPDATE praesidium_exception_queue
            SET status=$3, updated_at_ms=$4
          WHERE tenant_id=$1 AND exception_id=$2 RETURNING *`,
        [this.tenantId, exceptionId, transition.to, atMs]);
      return { ok: true, record: { seq, ...record },
        exception: exceptionRow(upd.rows[0]), transition,
        settlementFabricated: false, blindRetryAllowed: false };
    });
  }
  async open() {
    const { rows } = await serializeOnClient(this.client, () =>
      this.client.query(
        `SELECT * FROM praesidium_exception_queue
          WHERE tenant_id=$1 AND status <> 'ACKNOWLEDGED'
          ORDER BY opened_at_ms, exception_id`, [this.tenantId]));
    return rows.map(exceptionRow);
  }
  async history() {
    const { rows } = await serializeOnClient(this.client, () =>
      this.client.query(
        `SELECT * FROM praesidium_exception_history
          WHERE tenant_id=$1 ORDER BY seq`, [this.tenantId]));
    return rows.map(historyRow);
  }
  /** Recompute the tenant decision chain from stored history. */
  async verifyHistory() {
    const history = await this.history();
    let prevHash = GENESIS_HASH;
    for (let i = 0; i < history.length; i++) {
      const r = history[i];
      const { seq, hash, ...record } = r;
      if (seq !== i || r.prevHash !== prevHash
          || hashOf('praesidium/exception-decision/v1', record) !== hash)
        return { ok: false, code: 'HISTORY_CHAIN_BROKEN', atSeq: i };
      prevHash = hash;
    }
    return { ok: true, length: history.length, head: prevHash };
  }
}

const SECRET_KEY = /secret|private|seed|password|passwd|mnemonic|api[_-]?key|token|authorization|credential|signing/i;
// Secret-SHAPED values are redacted wherever they sit (28 Dec 2026
// audit): a Stellar secret key, a Bearer credential, or a PEM block
// pasted into a free-text field must not ride into a sealed export
// that operators share with auditors.
const SECRET_VALUE = /\bS[A-Z2-7]{55}\b|Bearer\s+\S+|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const scrub = v => Array.isArray(v) ? v.map(scrub)
  : isObj(v) ? Object.fromEntries(Object.entries(v)
      .filter(([k]) => !SECRET_KEY.test(k))
      .map(([k, x]) => [k, scrub(x)]))
  : typeof v === 'string' && SECRET_VALUE.test(v) ? '[REDACTED]'
  : v;
// CSV formula injection: a cell whose trimmed text starts with
// = + - @ (or tab/CR) is prefixed with an apostrophe so spreadsheet
// apps render it as text, never execute it. obligationId is
// operator/seller-controlled and flows into these rows.
const csvCell = v => {
  const s = String(v ?? '');
  const safe = /^[=+@\t\r-]/.test(s.trimStart()) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
};
const csvCellLegacyV1 = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
// Deterministic CSV rendering of the reconciliation rows. The same
// function renders at export and re-renders at verification, so the
// CSV is bound to the hash-sealed JSON body: editing the CSV alone
// (or swapping in another batch's CSV) fails verification.
export function auditCsv(reconciliation, { legacyV1 = false } = {}) {
  const cell = legacyV1 ? csvCellLegacyV1 : csvCell;
  const rows = reconciliation?.rows ?? [];
  return [['obligationId', 'status', 'destination', 'asset',
    'amount', 'amountStroops', 'hash', 'ledger'].join(','),
    ...rows.map(r => [r.obligationId, r.status, r.destination, r.asset,
      r.amount, r.amountStroops, r.hash, r.ledger].map(cell).join(','))]
    .join('\n') + '\n';
}

/**
 * VERIFY — integrity-sealed audit export (JSON + CSV). The audit hash
 * covers the whole JSON package including csvHash; verification
 * re-renders the CSV deterministically from the sealed
 * reconciliation and compares it byte-for-byte, so CSV tampering is
 * detected exactly like JSON tampering. Stale exports are flagged.
 * Secrets are scrubbed before sealing.
 */
export function exportAuditEvidence({ batch = null,
  reconciliation = null, exceptions = [], timelines = [],
  labels = null, exportedAtMs = Date.now() } = {}) {
  // Scrub first, render CSV from the scrubbed body: the sealed JSON
  // and the CSV can never disagree about a redacted value. v2 adds
  // secret-shape redaction + CSV formula-injection defence; v1
  // exports still verify with their original rendering.
  const clean = scrub({ batch, reconciliation,
    exceptionHistory: exceptions, timelines, labels });
  const csv = auditCsv(clean.reconciliation);
  const body = { format: 'praesidium/audit-export/v2',
    exportedAtMs, ...clean, csvHash: sha256Hex(csv) };
  const auditHash = hashOf(body.format, body);
  return { ...body, auditHash, csv };
}
export function verifyAuditEvidence(pkg, opts = {}) {
  // Hostile packages (BigInt/circular/getter-throwing fields, null
  // opts) return an INVALID verdict, never a throw.
  try { return verifyAuditEvidenceInner(pkg, opts ?? {}); }
  catch { return { ok: false, code: 'MALFORMED_EXPORT',
    detail: 'audit package cannot be validated (hostile input)' }; }
}
function verifyAuditEvidenceInner(pkg,
  { nowMs = Date.now(), maxAgeMs = null } = {}) {
  if (!isObj(pkg)
    || !['praesidium/audit-export/v1', 'praesidium/audit-export/v2']
      .includes(pkg.format)
    || !/^[0-9a-f]{64}$/.test(pkg.auditHash ?? ''))
    return { ok: false, code: 'MALFORMED_EXPORT' };
  const { auditHash, csv, ...body } = pkg;
  if (hashOf(body.format, body) !== auditHash)
    return { ok: false, code: 'EVIDENCE_ALTERED',
      detail: 'audit hash mismatch — evidence was altered or is incomplete' };
  if (typeof csv !== 'string'
      || csv !== auditCsv(pkg.reconciliation,
        { legacyV1: pkg.format.endsWith('/v1') })
      || (pkg.csvHash != null && pkg.csvHash !== sha256Hex(csv)))
    return { ok: false, code: 'CSV_MISMATCH',
      detail: 'CSV does not match the deterministic rendering of the '
        + 'sealed reconciliation — CSV was altered or swapped' };
  const stale = maxAgeMs != null
    && nowMs - pkg.exportedAtMs > maxAgeMs;
  return { ok: true, auditHash, stale,
    detail: stale ? 'integrity valid but export is stale'
      : 'integrity valid (JSON hash + CSV regeneration); authenticity '
        + 'still requires a pinned hash/issuer' };
}
