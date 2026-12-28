// Cross-Channel Payment Intent Protection (innovation core, 27 Dec 2026).
//
// One business obligation (tenant + obligation id, stable business
// reference) may be claimed for execution at most once, whichever
// channel presents it through the gate against the same shared
// store: API, worker retry,
// recovery process, second instance, or a different payment rail that
// represents the same obligation. Identity is the business obligation,
// never amount+recipient similarity (recurring payouts are legitimate)
// and never the transaction hash / request id (both change per retry).
//
// Decisions are explicit and fail-closed:
//   ALLOW     first claim of this obligation; only this claim may sign
//   DUPLICATE same obligation, same canonical payload, already claimed
//   CONFLICT  same obligation, different payload (amount/recipient/
//             asset/sender/network/memo) or resubmitted after cancel
//   HOLD      cannot decide safely (malformed, recovery decision due)
//   UNKNOWN   prior attempt's outcome is unproven — not FAILED;
//             retry forbidden until ledger evidence resolves it
//
// Every decision emits a proof-carrying receipt chained to the
// previous one (intent id, canonical payload hash, decision, reason,
// evidence refs, ledger ref, timestamp, prev/current hash), verifiable
// without trusting the UI. Receipts carry hashes and ids only — never
// secrets, keys, or raw business payloads.
//
// Coordination scope is honest per store: memory = one process,
// file = one host (lockfile, src/file-intent-store.mjs — Node-only,
// split out so this decision core is browser-safe), PostgreSQL
// (src/stores/postgres-intent.mjs) = shared database across
// instances. No store claims distributed safety it does not have.
// This is not a network-wide exactly-once guarantee: a manual
// payment or any payment outside the gate, a payment under a new
// reference, or duplicate claims through separate stores cannot
// be prevented here.
import { randomUUID } from './random-id.mjs';
import { canonicalJson, sha256Hex, GENESIS_HASH } from './chain.mjs';
import { validateDestination, validateAssetLabel } from './validate.mjs';
import { brandCapability, capabilityOf } from './capability.mjs';

export const INTENT_DECISIONS = Object.freeze(
  ['ALLOW', 'DUPLICATE', 'CONFLICT', 'HOLD', 'UNKNOWN']);
export const INTENT_STATES = Object.freeze(['CLAIMED', 'SUBMITTED',
  'UNKNOWN', 'SETTLED', 'FAILED_CONFIRMED', 'SAFE_TO_RETRY', 'CANCELLED']);
export const RECOVERY_OUTCOMES = Object.freeze(['CONFIRMED_SUCCESS',
  'CONFIRMED_FAILURE', 'SAFE_TO_RETRY', 'PENDING_RECONCILIATION',
  'UNKNOWN']);

const cleanId = v => typeof v === 'string' && v.length > 0
  && v.length <= 256 && !/[\s\u0000-\u001f\u007f]/.test(v);
const HASH_RE = /^[0-9a-f]{64}$/;
export const MEMO_TYPES = Object.freeze(
  ['none', 'text', 'id', 'hash', 'return']);

/**
 * Normalize a Stellar memo to its canonical { memoType, memo } pair.
 * Type AND value are bound: an id/hash/return memo is a different
 * payment payload from a text memo that merely prints alike, and
 * from the same type carrying a different value. id memos normalize
 * through BigInt (leading zeros are the same memo), hash/return
 * memos are 32 bytes written as lowercase hex. Returns
 * { ok:true, memoType, memo } or { ok:false, error }.
 */
export function normalizeMemo(input = {}) {
  const raw = input.memo ?? '';
  const memoType = input.memoType ?? input.memo_type
    ?? (raw === '' || raw == null ? 'none' : 'text');
  if (!MEMO_TYPES.includes(memoType))
    return { ok: false, error: `memoType must be one of ${MEMO_TYPES.join('/')}` };
  if (memoType === 'none')
    return raw === '' || raw == null
      ? { ok: true, memoType, memo: '' }
      : { ok: false, error: 'memo present but memoType is none' };
  if (memoType === 'text') {
    if (typeof raw !== 'string')
      return { ok: false, error: 'text memo must be a string' };
    return new TextEncoder().encode(raw).length > 28
      ? { ok: false, error: 'text memo exceeds 28 bytes' }
      : { ok: true, memoType, memo: raw };
  }
  if (memoType === 'id') {
    const s = typeof raw === 'number' && Number.isSafeInteger(raw)
      && raw >= 0 ? String(raw) : raw;
    if (typeof s !== 'string' || !/^\d+$/.test(s)
        || BigInt(s) > 18446744073709551615n)
      return { ok: false,
        error: 'id memo must be an unsigned 64-bit integer' };
    return { ok: true, memoType, memo: BigInt(s).toString() };
  }
  // hash / return: 32 bytes as hex, case-insensitive on input.
  if (typeof raw !== 'string' || !/^[0-9a-fA-F]{64}$/.test(raw))
    return { ok: false, error: `${memoType} memo must be 32 bytes of hex` };
  return { ok: true, memoType, memo: raw.toLowerCase() };
}

/** Exact stroops for a Stellar amount string, or null when malformed. */
export function amountStroops(amount) {
  const m = /^(0|[1-9]\d*)(?:\.(\d{1,7}))?$/.exec(String(amount ?? ''));
  if (!m) return null;
  const st = BigInt(m[1]) * 10000000n
    + BigInt((m[2] ?? '').padEnd(7, '0') || '0');
  return st > 0n && st <= 9223372036854775807n ? st : null;
}

/**
 * Canonicalize one payment intent. Channel and request id are
 * deliberately excluded: they differ per retry and must not create a
 * new identity. Amount is bound in stroops, so "250", "250.0" and
 * "250.0000000" are the same payload while 1 stroop differs.
 * Returns { ok, canonical, intentId, canonicalPayloadHash } or
 * { ok:false, errors } — malformed input never canonicalizes.
 */
export function canonicalPaymentIntent(input = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { ok: false, errors: ['intent must be an object'] };
  if (!cleanId(input.tenantId)) errors.push('tenantId (stable operator/tenant identity) is required');
  if (!cleanId(input.obligationId)) errors.push('obligationId (stable business obligation identity) is required');
  const sender = validateDestination(input.sender, { allowMuxed: false });
  if (!sender.ok) errors.push(...sender.errors.map(e => `sender: ${e}`));
  const dest = validateDestination(input.destination);
  if (!dest.ok) errors.push(...dest.errors.map(e => `destination: ${e}`));
  const asset = validateAssetLabel(input.asset
    ?? (input.assetIssuer ? `${input.assetCode}:${input.assetIssuer}`
      : input.assetCode));
  if (!asset.ok) errors.push(...asset.errors.map(e => `asset: ${e}`));
  const stroops = amountStroops(input.amount);
  if (stroops === null) errors.push('amount must be a positive Stellar amount (max 7 decimals, int64 stroops)');
  const network = input.network ?? 'testnet';
  if (!['testnet', 'public'].includes(network))
    errors.push('network must be testnet or public');
  const memo = normalizeMemo(input);
  if (!memo.ok) errors.push(memo.error);
  // applicationId is an explicit namespace, enforced on every
  // re-presentation (see decideIntent / obligation stores), but it
  // is deliberately NOT folded into intentId: intentId is the
  // tenant+obligation identity already persisted in stores,
  // receipts and the Rust parity vectors, so changing its derivation
  // would orphan every existing record. Enforcement instead makes a
  // different applicationId on the same identity a CONFLICT, never
  // a silent second claim under the first application's record.
  const applicationId = input.applicationId ?? input.appId ?? null;
  if (applicationId != null && !cleanId(applicationId))
    errors.push('applicationId must be a clean namespace id when supplied');
  if (errors.length) return { ok: false, errors };
  const canonical = {
    tenantId: input.tenantId, obligationId: input.obligationId,
    sender: sender.destination, destination: dest.destination,
    asset: asset.label, amountStroops: stroops.toString(),
    network, memo: memo.memo, memoType: memo.memoType,
  };
  // Intent identity = business obligation only. Payload hash binds the
  // exact execution parameters, so a changed retry is a CONFLICT on
  // the same intent, not a new payment and not a silent duplicate.
  const intentId = sha256Hex('praesidium/intent-id/v1\n'
    + canonicalJson({ tenantId: canonical.tenantId,
      obligationId: canonical.obligationId }));
  // v2 binds memoType alongside the memo value (v1 bound the value
  // only, so non-text memos could not be represented at all).
  const canonicalPayloadHash = sha256Hex('praesidium/intent-payload/v2\n'
    + canonicalJson(canonical));
  return { ok: true, canonical, intentId, canonicalPayloadHash,
    applicationId };
}

const PAYLOAD_FIELDS = ['sender', 'destination', 'asset',
  'amountStroops', 'network', 'memo', 'memoType'];
// Records stored before memoType was bound carry no memoType; derive
// it from the stored value so an unchanged retry is not a false
// CONFLICT after upgrade (a genuinely changed type still conflicts).
const memoTypeOf = c => c?.memoType ?? (c?.memo ? 'text' : 'none');
export function intentConflictFields(a, b) {
  const fields = PAYLOAD_FIELDS.filter(f => f === 'memoType'
    ? memoTypeOf(a) !== memoTypeOf(b) : a?.[f] !== b?.[f]);
  const appA = a?.applicationId ?? null, appB = b?.applicationId ?? null;
  if (appA != null && appB != null && appA !== appB)
    fields.push('applicationId');
  return fields;
}

/** Proof-carrying decision receipt: hash-chained, UI-independent. */
const isStringArray = v => Array.isArray(v)
  && v.every(x => typeof x === 'string');
export function sealDecisionReceipt(fields, prevReceiptHash = GENESIS_HASH) {
  // A receipt is evidence: refuse to seal malformed fields instead of
  // hashing whatever arrived (object channel, NaN timestamp, ...).
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)
      || !Number.isSafeInteger(fields.seq) || fields.seq < 0
      || !INTENT_DECISIONS.includes(fields.decision)
      || typeof fields.reasonCode !== 'string' || !fields.reasonCode
      || !Number.isFinite(fields.timestampMs)
      || (fields.channel != null && typeof fields.channel !== 'string')
      || (fields.conflictFields != null && !isStringArray(fields.conflictFields))
      || (fields.evidenceRefs != null && !isStringArray(fields.evidenceRefs))
      || !HASH_RE.test(prevReceiptHash ?? ''))
    throw new TypeError('sealDecisionReceipt: malformed receipt fields (fail-closed)');
  const receipt = {
    format: 'praesidium/decision-receipt/v1',
    seq: fields.seq, intentId: fields.intentId ?? null,
    canonicalPayloadHash: fields.canonicalPayloadHash ?? null,
    decision: fields.decision, reasonCode: fields.reasonCode,
    channel: fields.channel ?? null,
    conflictFields: fields.conflictFields ?? [],
    evidenceRefs: fields.evidenceRefs ?? [],
    ledgerRef: fields.ledgerRef ?? null,
    timestampMs: fields.timestampMs,
    prevReceiptHash,
  };
  receipt.receiptHash = sha256Hex('praesidium/decision-receipt/v1\n'
    + canonicalJson(receipt));
  return receipt;
}
export function verifyDecisionReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)
      || receipt.format !== 'praesidium/decision-receipt/v1'
      || !INTENT_DECISIONS.includes(receipt.decision)
      || typeof receipt.reasonCode !== 'string' || !receipt.reasonCode
      || (receipt.channel != null && typeof receipt.channel !== 'string')
      || !isStringArray(receipt.conflictFields ?? [])
      || !isStringArray(receipt.evidenceRefs ?? [])
      || !Number.isSafeInteger(receipt.seq) || receipt.seq < 0
      || !Number.isFinite(receipt.timestampMs)
      || !HASH_RE.test(receipt.prevReceiptHash ?? '')
      || !HASH_RE.test(receipt.receiptHash ?? ''))
    return { ok: false, detail: 'malformed decision receipt' };
  const { receiptHash, ...rest } = receipt;
  let want;
  try {
    want = sha256Hex('praesidium/decision-receipt/v1\n'
      + canonicalJson(rest));
  } catch {
    return { ok: false, detail: 'malformed decision receipt' };
  }
  return want === receiptHash
    ? { ok: true, receiptHash }
    : { ok: false, detail: 'receipt hash mismatch (tampered)' };
}
/**
 * Verify a decision-receipt chain. Tamper, replay, reorder and
 * mid-chain removal are detected from the chain itself. Tail
 * truncation is only detectable against an externally pinned
 * expectedHead / expectedLength: a hash chain proves the presented
 * history is internally consistent, it does NOT prove the operator
 * or database did not rewrite or truncate the whole history — the
 * head must be anchored outside the operator's control (published,
 * countersigned, or ledger-anchored) for that. Trust boundary:
 * whoever controls the store and every copy of the head controls
 * the history; receipts make silent edits evident, not impossible.
 */
export function verifyDecisionChain(receipts,
  { expectedHead = null, expectedLength = null } = {}) {
  if (!Array.isArray(receipts))
    return { ok: false, detail: 'receipts must be an array' };
  if (expectedLength != null
      && (!Number.isSafeInteger(expectedLength) || expectedLength < 0))
    return { ok: false, detail: 'malformed expectedLength' };
  if (expectedHead != null && !HASH_RE.test(expectedHead))
    return { ok: false, detail: 'malformed expectedHead' };
  let prev = GENESIS_HASH;
  for (let i = 0; i < receipts.length; i++) {
    const r = receipts[i];
    if (!r || typeof r !== 'object')
      return { ok: false, detail: `receipt ${i}: malformed decision receipt` };
    if (r.seq !== i) return { ok: false, detail: `receipt ${i}: seq ${r.seq} (missing/reordered)` };
    if (r.prevReceiptHash !== prev)
      return { ok: false, detail: `receipt ${i}: prev hash mismatch (fork/reorder/truncate)` };
    const v = verifyDecisionReceipt(r);
    if (!v.ok) return { ok: false, detail: `receipt ${i}: ${v.detail}` };
    prev = r.receiptHash;
  }
  if (expectedLength != null && receipts.length !== expectedLength)
    return { ok: false,
      detail: `length ${receipts.length} != expected ${expectedLength} (truncated/extended)` };
  if (expectedHead != null && prev !== expectedHead)
    return { ok: false, detail: 'head hash != expected published head (truncated/rewritten)' };
  return { ok: true, length: receipts.length, head: prev };
}

/**
 * Pure decision reducer shared by every store (memory/file/Postgres),
 * so coordination scope differs but semantics never do.
 * existing: stored record | null. Returns the decision plus the next
 * record to persist (null = record unchanged).
 */
export function decideIntent(existing, canon, { channel = null,
  nowMs = Date.now(), claimId = randomUUID() } = {}) {
  if (!Number.isFinite(nowMs))
    throw new TypeError('decideIntent requires a finite nowMs (fail-closed)');
  if (channel != null && typeof channel !== 'string')
    throw new TypeError('decideIntent channel must be a string (fail-closed)');
  const base = { intentId: canon.intentId,
    canonicalPayloadHash: canon.canonicalPayloadHash, channel };
  if (!existing) {
    const record = { intentId: canon.intentId, canonical: canon.canonical,
      applicationId: canon.applicationId ?? null,
      canonicalPayloadHash: canon.canonicalPayloadHash, state: 'CLAIMED',
      generation: 1, claimId, channel, txHash: null, ledger: null,
      createdAtMs: nowMs, updatedAtMs: nowMs };
    return { ...base, decision: 'ALLOW', reasonCode: 'FIRST_CLAIM',
      claimId, generation: 1, record };
  }
  const conflictFields = intentConflictFields(
    { ...existing.canonical,
      applicationId: existing.applicationId
        ?? existing.canonical?.applicationId ?? null },
    { ...canon.canonical, applicationId: canon.applicationId ?? null });
  if (conflictFields.length)
    return { ...base, decision: 'CONFLICT',
      reasonCode: 'PAYLOAD_CHANGED', conflictFields, record: null };
  switch (existing.state) {
    case 'CLAIMED': case 'SUBMITTED':
      return { ...base, decision: 'DUPLICATE',
        reasonCode: existing.state === 'CLAIMED'
          ? 'ALREADY_CLAIMED' : 'ALREADY_SUBMITTED', record: null };
    case 'SETTLED':
      return { ...base, decision: 'DUPLICATE',
        reasonCode: 'ALREADY_SETTLED',
        ledgerRef: existing.ledger != null
          ? { hash: existing.txHash, ledger: existing.ledger } : null,
        record: null };
    case 'UNKNOWN':
      return { ...base, decision: 'UNKNOWN',
        reasonCode: 'OUTCOME_UNCERTAIN_RETRY_FORBIDDEN', record: null };
    case 'CANCELLED':
      return { ...base, decision: 'CONFLICT',
        reasonCode: 'CANCELLED_INTENT_RESUBMITTED', record: null };
    case 'FAILED_CONFIRMED':
      // Proven failure does not auto-authorize a retry: recovery must
      // explicitly mark SAFE_TO_RETRY from evidence first.
      return { ...base, decision: 'HOLD',
        reasonCode: 'RECOVERY_DECISION_REQUIRED', record: null };
    case 'SAFE_TO_RETRY': {
      const record = { ...existing, state: 'CLAIMED',
        generation: existing.generation + 1, claimId, channel,
        txHash: null, ledger: null, updatedAtMs: nowMs };
      return { ...base, decision: 'ALLOW',
        reasonCode: 'RETRY_AFTER_PROVEN_FAILURE', claimId,
        generation: record.generation, record };
    }
    default:
      return { ...base, decision: 'HOLD',
        reasonCode: 'UNRECOGNIZED_STATE_FAIL_CLOSED', record: null };
  }
}

/**
 * Recovery intelligence: decide from evidence, never from a timeout.
 * A single "not found" proves nothing. SAFE_TO_RETRY requires either
 * a ledger-included failed transaction bound to this intent, or a
 * complete multi-source scan past the transaction's validity window.
 * Contradictory or incomplete evidence stays UNKNOWN/PENDING.
 */
export function assessRecovery(record, evidence = {}) {
  const ev = evidence ?? {};
  const refs = [];
  if (ev.hash) refs.push(`tx:${ev.hash}`);
  if (ev.ledger != null) refs.push(`ledger:${ev.ledger}`);
  const out = (outcome, reasonCode) => ({ outcome, reasonCode,
    evidenceRefs: refs,
    // operationIndex binds the exact ledger operation, not just the
    // transaction: one operation can settle exactly one obligation
    // (store-level uniqueness, master upgrade 28 Dec 2026).
    ledgerRef: ev.hash && ev.ledger != null
      ? { hash: ev.hash, ledger: ev.ledger,
          ...(Number.isSafeInteger(ev.operationIndex)
              && ev.operationIndex >= 0
            ? { operationIndex: ev.operationIndex } : {}) }
      : null });
  if (!record) return out('UNKNOWN', 'NO_INTENT_RECORD');
  if (ev.contradictory === true || ev.sourcesAgree === false)
    return out('UNKNOWN', 'CONTRADICTORY_EVIDENCE');
  // Mismatched evidence never settles this intent: evidence naming a
  // different intent, or a different tx hash than the one recorded at
  // submission, is held UNKNOWN (fail-closed) for reconciliation.
  if (ev.intentId != null && record.intentId != null
      && ev.intentId !== record.intentId)
    return out('UNKNOWN', 'EVIDENCE_INTENT_MISMATCH');
  if (ev.hash != null && record.txHash != null
      && String(ev.hash).toLowerCase() !== String(record.txHash).toLowerCase())
    return out('UNKNOWN', 'EVIDENCE_HASH_MISMATCH');
  if (ev.ledger != null && record.ledger != null
      && ev.ledger !== record.ledger)
    return out('UNKNOWN', 'EVIDENCE_LEDGER_MISMATCH');
  // A transaction that closed long before this claim existed is a
  // pre-existing payment, not this obligation's execution, however
  // well its attributes match (settlement replay). Bounded clock
  // skew only; undated evidence is judged by the other bindings.
  const evCreatedMs = Number.isFinite(ev.createdAtMs) ? ev.createdAtMs
    : ev.createdAt != null ? Date.parse(ev.createdAt) : NaN;
  if (Number.isFinite(evCreatedMs) && Number.isFinite(record.createdAtMs)
      && evCreatedMs < record.createdAtMs - 5 * 60 * 1000)
    return out('UNKNOWN', 'EVIDENCE_PREDATES_CLAIM');
  // Stale evidence (observed before the record last advanced, e.g. a
  // pre-submission scan replayed after UNKNOWN) proves nothing now.
  if (Number.isFinite(ev.observedAtMs)
      && Number.isFinite(record.updatedAtMs)
      && ev.observedAtMs < record.updatedAtMs)
    return out('UNKNOWN', 'STALE_EVIDENCE');
  if (ev.found === true) {
    if (ev.complete !== true || ev.operationMatches !== true)
      return out('PENDING_RECONCILIATION', 'INCOMPLETE_LEDGER_EVIDENCE');
    if (!HASH_RE.test(String(ev.hash ?? '').toLowerCase())
        || !Number.isSafeInteger(ev.ledger) || ev.ledger <= 0)
      return out('PENDING_RECONCILIATION', 'MALFORMED_LEDGER_EVIDENCE');
    if (ev.successful === true)
      return out('CONFIRMED_SUCCESS', 'LEDGER_SETTLEMENT_BOUND_TO_INTENT');
    if (ev.successful === false)
      return out('CONFIRMED_FAILURE', 'LEDGER_INCLUDED_FAILURE');
    return out('PENDING_RECONCILIATION', 'SUCCESS_FLAG_UNPROVEN');
  }
  if (ev.found === false) {
    // Absence proof must also be timestamped at/after the record
    // last advanced: an undated scan assertion (e.g. a trivial
    // validBeforeLedger=1 window) proves nothing about THIS
    // submission and must never authorize a retry.
    const provenAbsent = ev.completeScan === true
      && ev.sourcesAgree === true
      && Number.isSafeInteger(ev.checks) && ev.checks >= 2
      && Number.isSafeInteger(ev.validBeforeLedger) && ev.validBeforeLedger > 0
      && Number.isSafeInteger(ev.scannedThroughLedger)
      && ev.scannedThroughLedger >= ev.validBeforeLedger
      && Number.isFinite(ev.observedAtMs)
      && (!Number.isFinite(record.updatedAtMs)
        || ev.observedAtMs >= record.updatedAtMs);
    if (provenAbsent)
      return out('SAFE_TO_RETRY', 'ABSENCE_PROVEN_PAST_VALIDITY_WINDOW');
    return out('UNKNOWN', 'NOT_FOUND_ONCE_PROVES_NOTHING');
  }
  return out('PENDING_RECONCILIATION', 'EVIDENCE_NOT_YET_COLLECTED');
}

const RECOVERY_STATE = { CONFIRMED_SUCCESS: 'SETTLED',
  CONFIRMED_FAILURE: 'FAILED_CONFIRMED', SAFE_TO_RETRY: 'SAFE_TO_RETRY',
  PENDING_RECONCILIATION: 'UNKNOWN', UNKNOWN: 'UNKNOWN' };

/** Shared transition logic: returns { ok, record, decision, reasonCode }
 *  or a refusal. Only the claim holder may advance a claim. */
export function transitionIntent(existing, event, { claimId = null,
  txHash = null, evidence = null, nowMs = Date.now() } = {}) {
  if (!Number.isFinite(nowMs))
    throw new TypeError('transitionIntent requires a finite nowMs (fail-closed)');
  const refuse = reasonCode => ({ ok: false, decision: 'HOLD',
    reasonCode, record: null });
  if (!existing) return refuse('NO_INTENT_RECORD');
  const holder = claimId && claimId === existing.claimId;
  if (event === 'SUBMITTED' || event === 'UNKNOWN' || event === 'CANCEL') {
    if (!holder) return refuse('NOT_CLAIM_HOLDER');
  }
  switch (event) {
    case 'SUBMITTED': {
      if (existing.state !== 'CLAIMED') return refuse('INVALID_TRANSITION');
      if (!HASH_RE.test(String(txHash ?? '').toLowerCase()))
        return refuse('MALFORMED_TX_HASH');
      return { ok: true, decision: 'HOLD', reasonCode: 'SUBMITTED_RECORDED',
        record: { ...existing, state: 'SUBMITTED',
          txHash: String(txHash).toLowerCase(), updatedAtMs: nowMs } };
    }
    case 'UNKNOWN': {
      if (!['CLAIMED', 'SUBMITTED'].includes(existing.state))
        return refuse('INVALID_TRANSITION');
      return { ok: true, decision: 'UNKNOWN',
        reasonCode: 'OUTCOME_UNCERTAIN_RETRY_FORBIDDEN',
        record: { ...existing, state: 'UNKNOWN', updatedAtMs: nowMs } };
    }
    case 'CANCEL': {
      // Cancel is only safe before submission; after that the payment
      // may already exist on the ledger.
      if (existing.state !== 'CLAIMED') return refuse('CANCEL_AFTER_SUBMIT_FORBIDDEN');
      return { ok: true, decision: 'HOLD', reasonCode: 'INTENT_CANCELLED',
        record: { ...existing, state: 'CANCELLED', updatedAtMs: nowMs } };
    }
    case 'RECOVER': {
      if (!['UNKNOWN', 'SUBMITTED', 'FAILED_CONFIRMED'].includes(existing.state))
        return refuse('INVALID_TRANSITION');
      const a = assessRecovery(existing, evidence ?? {});
      // CONFIRMED_FAILURE may be promoted to SAFE_TO_RETRY only by a
      // second, explicit recovery pass — never in the same breath.
      const state = existing.state === 'FAILED_CONFIRMED'
        && a.outcome === 'CONFIRMED_FAILURE'
        ? 'SAFE_TO_RETRY' : RECOVERY_STATE[a.outcome];
      return { ok: true,
        decision: a.outcome === 'CONFIRMED_SUCCESS' ? 'DUPLICATE'
          : a.outcome === 'SAFE_TO_RETRY' || state === 'SAFE_TO_RETRY'
            ? 'HOLD' : 'UNKNOWN',
        reasonCode: state === 'SAFE_TO_RETRY'
          && a.outcome === 'CONFIRMED_FAILURE'
          ? 'RETRY_AUTHORIZED_AFTER_PROVEN_FAILURE' : a.reasonCode,
        recoveryOutcome: a.outcome, evidenceRefs: a.evidenceRefs,
        ledgerRef: a.ledgerRef,
        // Only confirmed outcomes may bind a ledger ref: UNKNOWN /
        // PENDING evidence (incl. mismatched hashes) must never
        // overwrite the recorded submission hash/ledger.
        record: { ...existing, state,
          txHash: (a.outcome === 'CONFIRMED_SUCCESS'
            || a.outcome === 'CONFIRMED_FAILURE')
            ? (a.ledgerRef?.hash ?? existing.txHash) : existing.txHash,
          ledger: (a.outcome === 'CONFIRMED_SUCCESS'
            || a.outcome === 'CONFIRMED_FAILURE')
            ? (a.ledgerRef?.ledger ?? existing.ledger) : existing.ledger,
          operationIndex: a.outcome === 'CONFIRMED_SUCCESS'
            ? (a.ledgerRef?.operationIndex ?? existing.operationIndex
              ?? null)
            : (existing.operationIndex ?? null),
          updatedAtMs: nowMs } };
    }
    default: return refuse('UNKNOWN_EVENT');
  }
}

// --- Stores ---------------------------------------------------------
// Sync store contract: transact(fn(tx)) where tx = { get(intentId),
// put(record), lastReceipt(), appendReceipt(receipt), receipts() }.
// The whole evaluate/transition runs inside transact, so claim +
// receipt append are one atomic section per store scope.
export class MemoryIntentStore {
  constructor() { this.records = new Map(); this.chain = [];
    brandCapability(this, { scope: 'in-process-memory' }); }
  transact(fn) {
    return fn({ get: id => this.records.get(id) ?? null,
      put: r => this.records.set(r.intentId, r),
      lastReceipt: () => this.chain[this.chain.length - 1] ?? null,
      appendReceipt: r => this.chain.push(r),
      receipts: () => [...this.chain] });
  }
  receipts() { return [...this.chain]; }
}

export class CrossChannelIntentGuard {
  constructor(store = new MemoryIntentStore()) {
    this.store = store;
    const cap = capabilityOf(store);
    if (cap) brandCapability(this, { persistent: cap.persistent,
      shared: cap.shared, durable: cap.durable, async: cap.async,
      scope: cap.scope });
  }
  get capability() { return capabilityOf(this.store); }

  #receipt(tx, fields) {
    const prev = tx.lastReceipt();
    const receipt = sealDecisionReceipt(
      { ...fields, seq: prev ? prev.seq + 1 : 0 },
      prev ? prev.receiptHash : GENESIS_HASH);
    tx.appendReceipt(receipt);
    return receipt;
  }

  /** Evaluate one channel's attempt. ALLOW is the only decision that
   *  may proceed to signing, and only for the returned claimId. */
  evaluate(input, { channel = null, nowMs = Date.now() } = {}) {
    const canon = canonicalPaymentIntent(input);
    return this.store.transact(tx => {
      if (!canon.ok) {
        const receipt = this.#receipt(tx, { intentId: null,
          canonicalPayloadHash: null, decision: 'HOLD',
          reasonCode: 'MALFORMED_INTENT', channel, timestampMs: nowMs });
        return { decision: 'HOLD', reasonCode: 'MALFORMED_INTENT',
          errors: canon.errors, receipt: structuredClone(receipt) };
      }
      const existing = tx.get(canon.intentId);
      const d = decideIntent(existing, canon, { channel, nowMs });
      if (d.record) tx.put(d.record);
      const receipt = this.#receipt(tx, { intentId: d.intentId,
        canonicalPayloadHash: d.canonicalPayloadHash,
        decision: d.decision, reasonCode: d.reasonCode, channel,
        conflictFields: d.conflictFields ?? [],
        ledgerRef: d.ledgerRef ?? null, timestampMs: nowMs });
      return { decision: d.decision, reasonCode: d.reasonCode,
        intentId: d.intentId, canonicalPayloadHash: d.canonicalPayloadHash,
        conflictFields: d.conflictFields ?? [],
        claimId: d.claimId ?? null, generation: d.generation ?? null,
        state: d.record?.state ?? existing?.state ?? null,
        receipt: structuredClone(receipt) };
    });
  }

  transition(intentId, event, opts = {}) {
    const nowMs = opts.nowMs ?? Date.now();
    return this.store.transact(tx => {
      const existing = tx.get(intentId);
      const t = transitionIntent(existing, event, { ...opts, nowMs });
      if (t.ok && t.record) tx.put(t.record);
      const receipt = this.#receipt(tx, { intentId,
        canonicalPayloadHash: existing?.canonicalPayloadHash ?? null,
        decision: t.decision, reasonCode: t.reasonCode,
        channel: opts.channel ?? null,
        evidenceRefs: t.evidenceRefs ?? [],
        ledgerRef: t.ledgerRef ?? null, timestampMs: nowMs });
      return { ok: t.ok, decision: t.decision, reasonCode: t.reasonCode,
        recoveryOutcome: t.recoveryOutcome ?? null,
        state: t.record?.state ?? existing?.state ?? null,
        receipt: structuredClone(receipt) };
    });
  }

  get(intentId) {
    // Deep clone: callers must never mutate the stored record
    // (state/canonical) through the returned reference.
    const record = this.store.transact(tx => tx.get(intentId));
    return record == null ? null : structuredClone(record);
  }
  receipts() { return structuredClone(this.store.receipts()); }
  verifyChain() { return verifyDecisionChain(this.receipts()); }
}
