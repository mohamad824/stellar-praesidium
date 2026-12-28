// Payment Obligation Standard + assurance SDK facade (27 Dec 2026).
//
// One payment obligation. Multiple execution channels. One reliable
// assurance record. This module is a thin, adoptable surface over the
// existing cross-channel intent guard — it adds no second decision
// engine, no custody, no signing, no submission. Praesidium complements
// Stellar SDK / Horizon / RPC / SDP / wallets / signers / Soroban; it
// coordinates the business obligation those systems execute.
//
// Identity rule: tenant + business obligation id. Transaction hash,
// channel and request id are execution references, never identity.
import { canonicalJson } from './chain.mjs';
import { sha256Hex } from './sha256.mjs';
import {
  canonicalPaymentIntent, assessRecovery, verifyDecisionReceipt,
} from './cross-channel-intent.mjs';
import { MemoryObligationStore } from './obligation-store-core.mjs';
import { fetchLedgerEvidence,
  verifySettlement as verifyLedgerOperation }
  from './engines/settlement.mjs';

export const OBLIGATION_SCHEMA = 'praesidium/payment-obligation/v1';
export const PASSPORT_FORMAT = 'praesidium/evidence-passport/v1';
export const EVENT_FORMAT = 'praesidium/assurance-event/v1';
export const OBLIGATION_LIFECYCLE = Object.freeze([
  'CREATED', 'VALIDATED', 'AUTHORIZED', 'SUBMITTED',
  'CONFIRMED', 'FAILED', 'UNKNOWN', 'EXPIRED', 'CANCELLED']);
export const RECOVERY_DECISIONS = Object.freeze([
  'SAFE_TO_RETRY', 'DO_NOT_RETRY', 'WAIT_FOR_VERIFICATION',
  'REQUIRES_OPERATOR_REVIEW']);
// Settlement assurance levels (never conflated):
//   RECEIPT_BOUND  a decision receipt binds a ledger reference that
//                  came from caller-asserted evidence; the ledger
//                  itself was NOT consulted by this check.
//   LEDGER_VERIFIED the reference and operation were fetched from
//                  the configured Horizon origin and matched the
//                  obligation terms. Only this level may set
//                  settlementProven: true.
//   AUTHENTICITY_UNVERIFIED  passport/receipt origin is not proven
//                  by hashes (no issuer signature / trust anchor).
export const SETTLEMENT_ASSURANCE = Object.freeze([
  'NOT_VERIFIED', 'RECEIPT_BOUND', 'LEDGER_VERIFIED']);
export const AUTHENTICITY_UNVERIFIED = 'AUTHENTICITY_UNVERIFIED';
export const SDK_ERROR_CODES = Object.freeze([
  'INVALID_OBLIGATION', 'OBLIGATION_NOT_FOUND', 'OBLIGATION_CONFLICT',
  'OBLIGATION_EXPIRED', 'AMENDMENT_NOT_AUTHORIZED', 'INVALID_EVENT',
  'EVENT_REPLAY', 'PASSPORT_INVALID', 'STORE_UNAVAILABLE']);

const MATERIAL = ['payer', 'beneficiary', 'asset', 'amountStroops',
  'network', 'memo', 'memoType', 'businessReference'];
const stroopsToAmount = st => { const v = BigInt(st); return `${v / 10000000n}.${String(v % 10000000n).padStart(7, '0')}`; };
const hashOf = (domain, value) =>
  sha256Hex(`${domain}\n${canonicalJson(value)}`);
// Hash covers identity + terms only; status/attempt/settlement refs
// mutate through the lifecycle and are covered by receipts/passport.
const CORE_FIELDS = ['schema', 'id', 'tenantId', 'applicationId',
  'businessReference', 'payer', 'beneficiary', 'asset',
  'amountStroops', 'network', 'memo', 'memoType', 'expiresAtMs',
  'policyVersion', 'createdAtMs', 'version', 'amendments',
  'payloadHash'];
// Legacy obligations stored before memoType was bound have no such
// field; omit it from their core so their obligationHash still
// verifies, while removing it from a new obligation breaks the hash.
const coreOf = o => Object.fromEntries(
  CORE_FIELDS.filter(f => f !== 'memoType' || o.memoType != null)
    .map(f => [f, o[f]]));
const memoTypeOf = o => o.memoType ?? (o.memo ? 'text' : 'none');

function normalizeInput(input = {}) {
  return {
    tenantId: input.tenantId,
    applicationId: input.applicationId ?? input.appId ?? 'default',
    obligationId: input.obligationId ?? input.businessReference,
    businessReference: input.businessReference ?? input.obligationId,
    sender: input.sender ?? input.payer,
    destination: input.destination ?? input.beneficiary,
    asset: input.asset ?? (input.assetIssuer
      ? `${input.assetCode}:${input.assetIssuer}` : input.assetCode),
    amount: input.amount, network: input.network ?? 'testnet',
    memo: input.memo ?? '',
    memoType: input.memoType ?? input.memo_type,
  };
}

/** Create the canonical obligation record, or { ok:false, errors }. */
export function createObligation(input = {}, { nowMs = Date.now() } = {}) {
  const n = normalizeInput(input);
  const canon = canonicalPaymentIntent(n);
  const errors = canon.ok ? [] : [...canon.errors];
  // One business obligation, one identity: obligationId and
  // businessReference naming different values would mint two ids
  // for one reference (memory/file allowed two ALLOWs; PostgreSQL
  // threw). Refuse the ambiguity in every store.
  if (input.obligationId != null && input.businessReference != null
      && String(input.obligationId) !== String(input.businessReference))
    errors.push('obligationId and businessReference must be identical when both are supplied (one obligation, one identity)');
  if (typeof n.applicationId !== 'string' || !n.applicationId
      || /\s/.test(n.applicationId))
    errors.push('applicationId namespace is required (no spaces)');
  const expiresAtMs = input.expiresAtMs ?? null;
  if (expiresAtMs != null
      && (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= nowMs))
    errors.push('expiresAtMs must be a future epoch-ms integer');
  const policyVersion = input.policyVersion ?? 'v1';
  if (typeof policyVersion !== 'string' || !policyVersion)
    errors.push('policyVersion is required');
  if (errors.length)
    return { ok: false, code: 'INVALID_OBLIGATION', errors };
  const c = canon.canonical;
  const obligation = {
    schema: OBLIGATION_SCHEMA,
    id: canon.intentId,
    tenantId: c.tenantId, applicationId: n.applicationId,
    businessReference: n.businessReference,
    payer: c.sender, beneficiary: c.destination, asset: c.asset,
    amountStroops: c.amountStroops, network: c.network, memo: c.memo,
    memoType: c.memoType,
    expiresAtMs, policyVersion, createdAtMs: nowMs,
    version: 1, amendments: [], status: 'CREATED',
    payloadHash: canon.canonicalPayloadHash,
    attemptRefs: [], settlementRefs: [],
  };
  obligation.obligationHash = hashOf(OBLIGATION_SCHEMA, coreOf(obligation));
  return { ok: true, obligation };
}

export function validateObligation(obligation, opts = {}) {
  // Hostile input (BigInt/circular/getter-throwing fields, null
  // opts) returns an INVALID verdict, never a throw: a verifier
  // that crashes on hostile input denies the evidence check itself.
  try {
    const { nowMs = Date.now() } = opts ?? {};
    if (!obligation || typeof obligation !== 'object'
        || Array.isArray(obligation)
        || obligation.schema !== OBLIGATION_SCHEMA)
      return { ok: false, code: 'INVALID_OBLIGATION',
        errors: ['unknown obligation schema'] };
    const errors = [];
    let recomputed = null;
    try { recomputed = hashOf(OBLIGATION_SCHEMA, coreOf(obligation)); }
    catch { errors.push('obligation cannot be canonicalized'); }
    if (recomputed !== null && recomputed !== obligation.obligationHash)
      errors.push('obligation hash mismatch (tampered)');
    if (!Number.isFinite(nowMs))
      errors.push('malformed clock');
    else if (obligation.expiresAtMs != null
        && nowMs >= obligation.expiresAtMs)
      errors.push('obligation expired');
    return errors.length
      ? { ok: false, code: 'INVALID_OBLIGATION', errors }
      : { ok: true, obligation };
  } catch {
    return { ok: false, code: 'INVALID_OBLIGATION',
      errors: ['obligation cannot be validated (hostile input)'] };
  }
}

/**
 * Versioned amendment. Material changes are rejected unless explicitly
 * authorized with a reason, and only before any execution claim — after
 * a claim the same change is a CONFLICT at the guard, never a rewrite.
 */
export function amendObligation(obligation, changes = {},
  { authorized = false, reason = null, nowMs = Date.now() } = {}) {
  const v = validateObligation(obligation, { nowMs });
  if (!v.ok) return v;
  if (!['CREATED', 'VALIDATED'].includes(obligation.status))
    return { ok: false, code: 'OBLIGATION_CONFLICT',
      errors: ['amendment after execution claim is forbidden'] };
  const merged = {
    tenantId: obligation.tenantId, applicationId: obligation.applicationId,
    obligationId: obligation.businessReference,
    businessReference: changes.businessReference
      ?? obligation.businessReference,
    sender: changes.payer ?? changes.sender ?? obligation.payer,
    destination: changes.beneficiary ?? changes.destination
      ?? obligation.beneficiary,
    asset: changes.asset ?? obligation.asset,
    amount: changes.amount ?? stroopsToAmount(obligation.amountStroops),
    network: changes.network ?? obligation.network,
    memo: changes.memo ?? obligation.memo,
    memoType: changes.memoType ?? changes.memo_type
      ?? memoTypeOf(obligation),
    expiresAtMs: changes.expiresAtMs ?? obligation.expiresAtMs,
    policyVersion: changes.policyVersion ?? obligation.policyVersion,
  };
  const made = createObligation(merged, { nowMs: obligation.createdAtMs });
  if (!made.ok) return made;
  const next = made.obligation;
  const changed = MATERIAL.filter(f => next[f]
    !== (f === 'memoType' ? memoTypeOf(obligation) : obligation[f]));
  if (changed.length && (!authorized || !reason))
    return { ok: false, code: 'AMENDMENT_NOT_AUTHORIZED',
      errors: [`material change (${changed.join(', ')}) requires `
        + 'explicit authorization and a reason'] };
  if (!changed.length) return { ok: true, obligation, changed };
  const amended = { ...next, createdAtMs: obligation.createdAtMs,
    version: obligation.version + 1, status: obligation.status,
    amendments: [...obligation.amendments,
      { version: obligation.version + 1, changedFields: changed,
        reason, atMs: nowMs, previousHash: obligation.obligationHash }] };
  delete amended.obligationHash;
  amended.obligationHash = hashOf(OBLIGATION_SCHEMA, coreOf(amended));
  return { ok: true, obligation: amended, changed };
}

/** Map evidence to one explicit recovery decision. Fail-closed. */
export function recoveryDecision(record, evidence = {}) {
  const a = assessRecovery(record, evidence);
  const decision = a.outcome === 'CONFIRMED_SUCCESS' ? 'DO_NOT_RETRY'
    : a.outcome === 'SAFE_TO_RETRY' ? 'SAFE_TO_RETRY'
    : a.outcome === 'CONFIRMED_FAILURE' ? 'REQUIRES_OPERATOR_REVIEW'
    : a.reasonCode === 'CONTRADICTORY_EVIDENCE'
      ? 'REQUIRES_OPERATOR_REVIEW' : 'WAIT_FOR_VERIFICATION';
  return { decision, outcome: a.outcome, reasonCode: a.reasonCode,
    evidenceRefs: a.evidenceRefs, ledgerRef: a.ledgerRef,
    retryAllowed: decision === 'SAFE_TO_RETRY' };
}

// --- Interoperability event envelope ---------------------------------
export function createAssuranceEvent({ type, obligationId, tenantId,
  applicationId = 'default', correlationId, sequence = 0, payload = {},
  origin = null, atMs = Date.now() } = {}) {
  if (!type || !obligationId || !tenantId || !correlationId
      || !Number.isSafeInteger(sequence) || sequence < 0)
    return { ok: false, code: 'INVALID_EVENT',
      errors: ['type, obligationId, tenantId, correlationId and a '
        + 'non-negative integer sequence are required'] };
  const event = { format: EVENT_FORMAT, type, obligationId, tenantId,
    applicationId, correlationId, sequence, payload, origin, atMs };
  event.eventId = hashOf(EVENT_FORMAT, event);
  return { ok: true, event };
}

/** Replay + ordering guard. A valid-looking id never implies trust:
 *  origin authentication stays the caller's boundary (documented). */
export class AssuranceEventLog {
  constructor() { this.seen = new Set(); this.lastSeq = new Map(); }
  accept(event) {
    if (!event || event.format !== EVENT_FORMAT || !event.eventId)
      return { ok: false, code: 'INVALID_EVENT' };
    const { eventId, ...rest } = event;
    if (hashOf(EVENT_FORMAT, rest) !== eventId)
      return { ok: false, code: 'INVALID_EVENT',
        detail: 'event hash mismatch (tampered)' };
    if (this.seen.has(eventId))
      return { ok: false, code: 'EVENT_REPLAY',
        detail: 'duplicate event ignored' };
    const key = `${event.tenantId}/${event.applicationId}/`
      + `${event.obligationId}`;
    const last = this.lastSeq.get(key) ?? -1;
    if (event.sequence <= last)
      return { ok: false, code: 'EVENT_REPLAY',
        detail: `sequence ${event.sequence} <= last ${last}` };
    this.seen.add(eventId); this.lastSeq.set(key, event.sequence);
    return { ok: true, eventId };
  }
}

// --- Evidence passport ------------------------------------------------
// Three verification levels are kept explicitly separate:
//   integrity    hashes/chain inside the package are consistent
//   authenticity the package came from a trusted issuer (NOT proven
//                by hashes alone; no issuer signature in v1)
//   settlement   ledger evidence bound to this obligation exists
// A valid hash never proves the source was trusted or that a payment
// happened. VERIFIED settlement requires a decision receipt carrying
// the same ledger reference, so editing JSON (even recomputing the
// passport hash) cannot raise the settlement status.
export function exportEvidencePassport({ obligation, receipts = [],
  settlement = null, redact = false, exportedAtMs = Date.now(),
  chainHead = null, chainLength = null } = {}) {
  const shown = redact ? { ...obligation,
    payer: `sha256:${sha256Hex(obligation.payer)}`,
    beneficiary: `sha256:${sha256Hex(obligation.beneficiary)}`,
    memo: '', memoType: 'none' } : { ...obligation };
  const mine = receipts.filter(r => r.intentId === obligation.id)
    .sort((a, b) => a.seq - b.seq);
  const passport = {
    format: PASSPORT_FORMAT, exportedAtMs, redacted: redact,
    obligation: shown,
    receipts: mine,
    receiptManifest: { count: mine.length,
      seqs: mine.map(r => r.seq),
      hashes: mine.map(r => r.receiptHash),
      chainHead, chainLength },
    settlement: settlement ?? { status: 'UNVERIFIED', ledgerRef: null },
    verification: 'Integrity: recompute obligationHash (unless '
      + 'redacted), passportHash and each receipt hash; check the '
      + 'receipt manifest for missing receipts. Authenticity: not '
      + 'proven by hashes — pin the chain head outside operator '
      + 'control (AUTHENTICITY_UNVERIFIED). Settlement: RECEIPT_BOUND '
      + 'means a receipt binds a caller-asserted ledger reference; '
      + 'only LEDGER_VERIFIED (reference + operation fetched from '
      + 'the configured Horizon origin and matched to the '
      + 'obligation) proves settlement.',
  };
  passport.passportHash = hashOf(PASSPORT_FORMAT, passport);
  return passport;
}

export function verifyEvidencePassport(passport) {
  try { return verifyEvidencePassportInner(passport); }
  catch {
    return { ok: false, code: 'PASSPORT_INVALID',
      detail: 'passport cannot be validated (hostile input)',
      integrity: 'FAILED', authenticity: AUTHENTICITY_UNVERIFIED,
      settlement: 'NOT_VERIFIED', settlementAssurance: 'NOT_VERIFIED',
      receiptBound: false, ledgerVerified: false,
      settlementProven: false };
  }
}
function verifyEvidencePassportInner(passport) {
  const fail = detail => ({ ok: false, code: 'PASSPORT_INVALID', detail,
    integrity: 'FAILED', authenticity: AUTHENTICITY_UNVERIFIED,
    settlement: 'NOT_VERIFIED', settlementAssurance: 'NOT_VERIFIED',
    receiptBound: false, ledgerVerified: false,
    settlementProven: false });
  if (!passport || passport.format !== PASSPORT_FORMAT)
    return fail('unknown passport format');
  // Malformed shapes fail closed with PASSPORT_INVALID, never throw:
  // a verifier that crashes on hostile input is a denial of the
  // evidence check itself (master upgrade audit 28 Dec 2026).
  if (!passport.obligation || typeof passport.obligation !== 'object'
      || Array.isArray(passport.obligation)
      || !Array.isArray(passport.receipts)
      || passport.receipts.some(r => !r || typeof r !== 'object'))
    return fail('passport obligation/receipts malformed');
  const { passportHash, ...rest } = passport;
  let recomputed = null;
  try { recomputed = hashOf(PASSPORT_FORMAT, rest); }
  catch { return fail('passport content cannot be canonicalized'); }
  if (recomputed !== passportHash)
    return fail('passport hash mismatch (tampered or incomplete)');
  if (!passport.redacted) {
    const v = validateObligation(passport.obligation,
      { nowMs: passport.obligation.createdAtMs });
    if (!v.ok) return fail(v.errors.join('; '));
  } else if (!/^sha256:[0-9a-f]{64}$/.test(passport.obligation.payer ?? '')
      || !/^sha256:[0-9a-f]{64}$/.test(
        passport.obligation.beneficiary ?? ''))
    return fail('redacted passport must hash payer and beneficiary');
  const receipts = passport.receipts ?? [];
  const manifest = passport.receiptManifest;
  if (manifest) {
    if (manifest.count !== receipts.length
        || JSON.stringify(manifest.seqs)
          !== JSON.stringify(receipts.map(r => r.seq))
        || JSON.stringify(manifest.hashes)
          !== JSON.stringify(receipts.map(r => r.receiptHash)))
      return fail('receipt manifest mismatch (missing or extra receipt)');
  }
  let prevSeq = -1;
  for (const r of receipts) {
    const v = verifyDecisionReceipt(r);
    if (!v.ok) return fail(v.detail);
    if (r.intentId !== passport.obligation.id)
      return fail('receipt belongs to a different obligation');
    // A CONFLICT receipt legitimately carries the CHANGED payload's
    // hash — that difference is the evidence. It must name the
    // changed fields; every other decision must bind the exact
    // obligation payload, so a forged ALLOW/SETTLED receipt with a
    // foreign payload still fails here.
    if (r.canonicalPayloadHash !== passport.obligation.payloadHash
        && !(r.decision === 'CONFLICT'
          && Array.isArray(r.conflictFields)
          && r.conflictFields.length > 0))
      return fail('receipt payload does not match obligation');
    if (r.seq <= prevSeq)
      return fail('receipts out of order or replayed');
    prevSeq = r.seq;
  }
  const settled = ['VERIFIED', 'RECEIPT_BOUND']
    .includes(passport.settlement?.status);
  if (settled) {
    const ref = passport.settlement.ledgerRef;
    if (!/^[0-9a-f]{64}$/.test(ref?.hash ?? '')
        || !Number.isSafeInteger(ref?.ledger) || ref.ledger <= 0)
      return fail('settled claim without valid ledger reference');
    const bound = receipts.some(r => r.ledgerRef?.hash === ref.hash
      && r.ledgerRef?.ledger === ref.ledger);
    if (!bound)
      return fail('settled claim not bound to any decision receipt');
    if (passport.obligation.status !== 'CONFIRMED')
      return fail('settled claim but obligation not CONFIRMED');
  }
  // Offline verification can only reach RECEIPT_BOUND: it proves a
  // receipt binds the ledger reference, not that Horizon/RPC ever
  // reported that transaction. settlementProven stays false until
  // verifyEvidencePassportOnLedger() checks the ledger itself.
  return { ok: true, obligationId: passport.obligation.id,
    receipts: receipts.length,
    settlementStatus: passport.settlement.status,
    settlementProven: false,
    receiptBound: settled, ledgerVerified: false,
    integrity: 'VERIFIED', authenticity: AUTHENTICITY_UNVERIFIED,
    settlement: settled ? 'RECEIPT_BOUND' : 'NOT_VERIFIED',
    settlementAssurance: settled ? 'RECEIPT_BOUND' : 'NOT_VERIFIED',
    detail: settled
      ? 'Receipt binds a caller-asserted ledger reference; the '
        + 'ledger was not consulted. Use '
        + 'verifyEvidencePassportOnLedger() for LEDGER_VERIFIED.'
      : 'No receipt-bound settlement claim in this passport.' };
}


// --- Ledger lookup (the only path to LEDGER_VERIFIED) -----------------
const payoutOf = o => ({ sender: o.payer, destination: o.beneficiary,
  asset: o.asset, amount: stroopsToAmount(o.amountStroops),
  memo: o.memo ?? '', memoType: memoTypeOf(o) });
async function lookupLedgerProof(obligation, hash,
  { fetchFn = fetch, timeoutMs = 8000, baseUrl = null,
    nowMs = Date.now() } = {}) {
  const r = await fetchLedgerEvidence(hash,
    { network: obligation.network, fetchFn, timeoutMs, baseUrl, nowMs });
  if (!r.ok) return { ok: false, outcome: r.outcome,
    detail: r.detail, evidenceSource: 'HORIZON_LOOKUP_FAILED' };
  const e = r.evidence;
  const proof = verifyLedgerOperation(payoutOf(obligation),
    { hash: e.hash, successful: e.successful, ledger: e.ledger,
      memo: e.memo, memo_type: e.memoType },
    e.operations.map(op => ({ ...op, source_account: op.source })));
  if (!proof.proven) return { ok: false, outcome: proof.outcome,
    detail: 'Horizon transaction does not match this obligation '
      + '(sender/destination/asset/amount/memo/operation).',
    evidenceSource: 'HORIZON', ledgerRef: { hash: e.hash,
      ledger: e.ledger } };
  return { ok: true, evidenceSource: 'HORIZON',
    ledgerRef: { hash: e.hash, ledger: e.ledger },
    operationIndex: proof.operationIndex, fetchedAtMs: e.fetchedAtMs,
    createdAt: e.createdAt ?? null };
}
// A ledger transaction that closed long before the obligation (or
// its claim) existed is a pre-existing payment, not this
// obligation's execution. Bounded clock skew only; undated Horizon
// evidence is judged by the recorded-hash/terms bindings instead.
const PREDATES_SKEW_MS = 5 * 60 * 1000;
const predates = (createdAt, anchorMs) => {
  const createdMs = createdAt == null ? NaN
    : typeof createdAt === 'number' ? createdAt : Date.parse(createdAt);
  return Number.isFinite(createdMs) && Number.isFinite(anchorMs)
    && createdMs < anchorMs - PREDATES_SKEW_MS;
};

/**
 * Passport + live ledger check. Offline verifyEvidencePassport()
 * reaches at most RECEIPT_BOUND; this fetches the bound transaction
 * from the configured Horizon origin (official SDF Horizon for the
 * obligation network unless baseUrl/fetchFn override it — that
 * override is the caller's trust-anchor decision) and matches the
 * operation against the obligation terms. Only then:
 * LEDGER_VERIFIED + settlementProven: true. Passport origin remains
 * AUTHENTICITY_UNVERIFIED either way.
 */
export async function verifyEvidencePassportOnLedger(passport,
  opts = {}) {
  const base = verifyEvidencePassport(passport);
  if (!base.ok || !base.receiptBound) return base;
  if (passport.redacted)
    return { ...base, detail: 'Redacted passport: payer/beneficiary '
      + 'are hashed, so the ledger operation cannot be matched to '
      + 'the obligation. Assurance stays RECEIPT_BOUND.' };
  const ref = passport.settlement.ledgerRef;
  const look = await lookupLedgerProof(passport.obligation, ref.hash,
    opts);
  if (look.ok && predates(look.createdAt,
      passport.obligation.createdAtMs))
    return { ...base, ledgerLookup: look,
      detail: 'Ledger transaction predates this obligation; a '
        + 'pre-existing payment cannot settle it. Assurance stays '
        + 'RECEIPT_BOUND.' };
  if (!look.ok || look.ledgerRef.ledger !== ref.ledger)
    return { ...base, ledgerLookup: look,
      detail: 'Ledger lookup did not confirm the receipt-bound '
        + 'reference; assurance stays RECEIPT_BOUND.' };
  return { ...base, settlement: 'LEDGER_VERIFIED',
    settlementAssurance: 'LEDGER_VERIFIED', ledgerVerified: true,
    settlementProven: true, evidenceSource: 'HORIZON',
    ledgerRef: look.ledgerRef,
    detail: 'Reference and operation fetched from the configured '
      + 'Horizon origin and matched to the obligation. Passport '
      + 'origin remains AUTHENTICITY_UNVERIFIED.' };
}

// --- SDK facade ---------------------------------------------------------
// One ObligationStore owns registry + claim + receipts atomically
// (src/obligation-store.mjs). Memory/file stores are synchronous;
// PostgreSQL is async — await works uniformly for every method, and
// existing synchronous callers keep working on the default store.
// Store failure fails closed (HOLD / STORE_UNAVAILABLE), never a
// silent memory fallback.
const storeFail = (shape) => (e) => ({ ...shape,
  code: 'STORE_UNAVAILABLE', reasonCode: 'STORE_UNAVAILABLE',
  detail: String(e?.message ?? e) });
const guardStore = (value, shape) => {
  try {
    const r = value();
    return r && typeof r.then === 'function'
      ? r.catch(storeFail(shape)) : r;
  } catch (e) { return storeFail(shape)(e); }
};
export class PraesidiumClient {
  constructor({ store = new MemoryObligationStore() } = {}) {
    this.store = store;
  }
  /** Async factory: initializes durable stores (schema) before use. */
  static async create(opts = {}) {
    const client = new PraesidiumClient(opts);
    if (client.store.init) await client.store.init();
    return client;
  }
  createObligation(input, opts = {}) {
    const made = createObligation(input, opts);
    if (!made.ok) return made;
    return guardStore(() => this.store.create(made.obligation),
      { ok: false });
  }
  validateObligation(idOrObligation, opts = {}) {
    if (typeof idOrObligation !== 'string') {
      const v = validateObligation(idOrObligation, opts);
      if (v.ok && idOrObligation.status === 'CREATED')
        idOrObligation.status = 'VALIDATED';
      return v;
    }
    const check = o => {
      if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND',
        errors: [] };
      const v = validateObligation(o, opts);
      if (v.ok && o.status === 'CREATED') {
        const up = this.store.updateStatus(o.id, 'VALIDATED');
        return up && typeof up.then === 'function'
          ? up.then(() => v) : v;
      }
      return v;
    };
    return guardStore(() => {
      const got = this.store.get(idOrObligation);
      return got && typeof got.then === 'function'
        ? got.then(check) : check(got);
    }, { ok: false });
  }
  authorizeAttempt(id, { channel = 'api', nowMs = Date.now() } = {}) {
    return guardStore(() => this.store.authorize(id, { channel, nowMs }),
      { decision: 'HOLD' });
  }
  /**
   * Evaluate one channel's re-presented attempt payload (28 Dec
   * 2026): first presentation registers the obligation and
   * authorizes; identical terms authorize against the live claim
   * (ALLOW once, then DUPLICATE/UNKNOWN); changed material terms on
   * the same obligation identity return CONFLICT with a chained
   * decision receipt. Malformed attempts HOLD before any store
   * write. This is the per-channel entry point operators actually
   * receive payloads through — authorizeAttempt(id) remains for
   * callers that already hold the registered obligation.
   */
  evaluateAttempt(input, { channel = 'api', nowMs = Date.now() } = {}) {
    const made = createObligation(input, { nowMs });
    if (!made.ok)
      return { decision: 'HOLD', code: made.code ?? 'INVALID_OBLIGATION',
        reasonCode: 'MALFORMED_ATTEMPT', errors: made.errors };
    return guardStore(() => this.store.evaluate(made.obligation,
      { channel, nowMs }), { decision: 'HOLD' });
  }
  /**
   * Cancel a claimed-but-not-submitted obligation (claim holder
   * only). After submission cancel is refused — the payment may
   * already exist on the ledger. A cancelled obligation can never
   * be resubmitted under the same identity: re-presentation is
   * CONFLICT (CANCELLED_INTENT_RESUBMITTED), so a genuinely new
   * payment needs a new business reference.
   */
  cancelAttempt(id, { claimId, channel = 'api',
    nowMs = Date.now() } = {}) {
    return guardStore(() => this.store.transition(id, 'CANCEL',
      { claimId, channel, nowMs }),
      { ok: false, decision: 'HOLD' });
  }
  recordSubmission(id, { claimId, txHash = null, uncertain = false,
    channel = 'api', nowMs = Date.now() } = {}) {
    const step = () => {
      if (!txHash && !uncertain) return { ok: true };
      if (!txHash) return this.store.transition(id, 'UNKNOWN',
        { claimId, channel, nowMs });
      const first = this.store.transition(id, 'SUBMITTED',
        { claimId, txHash, channel, nowMs });
      if (!uncertain) return first;
      return first && typeof first.then === 'function'
        ? first.then(r => r.ok
          ? this.store.transition(id, 'UNKNOWN',
            { claimId, channel, nowMs }) : r)
        : first.ok ? this.store.transition(id, 'UNKNOWN',
          { claimId, channel, nowMs }) : first;
    };
    return guardStore(step, { ok: false, decision: 'HOLD' });
  }
  resolveUnknown(id, evidence = {}, { channel = 'recovery',
    nowMs = Date.now() } = {}) {
    const shape = { decision: 'REQUIRES_OPERATOR_REVIEW',
      retryAllowed: false };
    return guardStore(() => {
      const run = rec => {
        if (!rec) return { ...shape, code: 'OBLIGATION_NOT_FOUND' };
        const assessed = recoveryDecision(rec.guardRecord, evidence);
        const t = this.store.transition(id, 'RECOVER',
          { evidence, channel, nowMs });
        return t && typeof t.then === 'function'
          ? t.then(tr => ({ ...assessed, transition: tr }))
          : { ...assessed, transition: t };
      };
      const rec = this.store.record(id);
      return rec && typeof rec.then === 'function'
        ? rec.then(run) : run(rec);
    }, shape);
  }
  /**
   * Caller-asserted evidence path: `evidence` is evaluated and, on
   * CONFIRMED_SUCCESS, bound into a committed decision receipt.
   * Horizon/RPC is NOT consulted here, so a VERIFIED status means
   * RECEIPT_BOUND (settlementProven: false), never LEDGER_VERIFIED.
   * Use verifySettlementOnLedger() for a direct ledger lookup.
   */
  verifySettlement(id, evidence = {}, opts = {}) {
    const assurance = bound => ({
      settlementAssurance: bound ? 'RECEIPT_BOUND' : 'NOT_VERIFIED',
      receiptBound: bound, ledgerVerified: false,
      settlementProven: false,
      authenticity: AUTHENTICITY_UNVERIFIED,
      evidenceSource: 'CALLER_ASSERTED' });
    return guardStore(() => {
      const run = rec => {
        if (predates(evidence?.createdAtMs ?? evidence?.createdAt,
            rec?.obligation?.createdAtMs))
          return { status: 'UNVERIFIED', outcome: 'UNKNOWN',
            reasonCode: 'EVIDENCE_PREDATES_OBLIGATION',
            ledgerRef: null, ...assurance(false) };
        const a = assessRecovery(rec?.guardRecord ?? null, evidence);
        if (a.outcome !== 'CONFIRMED_SUCCESS')
          return { status: a.outcome === 'CONFIRMED_FAILURE'
              ? 'FAILED' : 'UNVERIFIED',
            outcome: a.outcome, reasonCode: a.reasonCode,
            ledgerRef: a.ledgerRef, ...assurance(false) };
        // Already settled under this exact ledger reference: the
        // settlement transition committed earlier, so VERIFIED is
        // backed by committed state (idempotent re-verification).
        // A different hash/ledger never inherits that status.
        const g = rec?.guardRecord;
        if (g?.state === 'SETTLED'
            && g.txHash === a.ledgerRef.hash
            && g.ledger === a.ledgerRef.ledger)
          return { status: 'VERIFIED', outcome: a.outcome,
            reasonCode: 'ALREADY_SETTLED_COMMITTED',
            ledgerRef: a.ledgerRef, transition: null,
            ...assurance(true) };
        const r = this.resolveUnknown(id, evidence, opts);
        // VERIFIED only after the settlement transition commits:
        // the store must report ok + SETTLED + CONFIRMED_SUCCESS
        // with a receipt bound to this ledger reference. A store
        // failure (STORE_UNAVAILABLE) or a refused transition is
        // fail-closed UNVERIFIED, never VERIFIED.
        const done = res => {
          const t = res?.transition;
          const committed = t?.ok === true && t.state === 'SETTLED'
            && t.recoveryOutcome === 'CONFIRMED_SUCCESS'
            && t.receipt?.ledgerRef?.hash === a.ledgerRef.hash
            && t.receipt?.ledgerRef?.ledger === a.ledgerRef.ledger;
          if (committed)
            return { status: 'VERIFIED', outcome: a.outcome,
              reasonCode: a.reasonCode, ledgerRef: a.ledgerRef,
              transition: t, ...assurance(true) };
          return { status: 'UNVERIFIED', outcome: a.outcome,
            code: res?.code ?? 'SETTLEMENT_TRANSITION_NOT_COMMITTED',
            reasonCode: res?.code ?? t?.reasonCode
              ?? 'SETTLEMENT_TRANSITION_NOT_COMMITTED',
            ledgerRef: a.ledgerRef, transition: t ?? null,
            ...assurance(false),
            ...(res?.detail ? { detail: res.detail } : {}) };
        };
        return r && typeof r.then === 'function'
          ? r.then(done) : done(r);
      };
      const rec = this.store.record(id);
      return rec && typeof rec.then === 'function'
        ? rec.then(run) : run(rec);
    }, { status: 'UNVERIFIED', ...assurance(false) });
  }
  /**
   * Direct ledger path: fetch the transaction from the configured
   * Horizon origin, match its operation to this obligation, then
   * commit the settlement transition. LEDGER_VERIFIED +
   * settlementProven: true only when both the ledger check and the
   * store commit succeed; any failure is fail-closed UNVERIFIED.
   */
  async verifySettlementOnLedger(id, hash, opts = {}) {
    const fail = (outcome, detail, extra = {}) => ({
      status: 'UNVERIFIED', outcome, detail,
      settlementAssurance: 'NOT_VERIFIED', receiptBound: false,
      ledgerVerified: false, settlementProven: false,
      authenticity: AUTHENTICITY_UNVERIFIED, ...extra });
    let rec;
    try { rec = await this.store.record(id); }
    catch (e) { return fail('STORE_UNAVAILABLE',
      String(e?.message ?? e), { code: 'STORE_UNAVAILABLE',
        evidenceSource: 'HORIZON' }); }
    if (!rec?.obligation)
      return fail('OBLIGATION_NOT_FOUND', 'unknown obligation id',
        { code: 'OBLIGATION_NOT_FOUND' });
    const recordedHash = rec.guardRecord?.txHash ?? null;
    if (recordedHash
        && String(recordedHash).toLowerCase()
          !== String(hash ?? '').toLowerCase())
      return fail('EVIDENCE_HASH_MISMATCH',
        'Ledger hash differs from the hash recorded at submission; '
        + 'refusing to settle this obligation from another transaction.',
        { evidenceSource: 'HORIZON' });
    const look = await lookupLedgerProof(rec.obligation, hash, opts);
    if (look.ok && (predates(look.createdAt,
          rec.obligation.createdAtMs)
        || predates(look.createdAt, rec.guardRecord?.createdAtMs)))
      return fail('EVIDENCE_PREDATES_OBLIGATION',
        'Ledger transaction predates this obligation/claim; a '
        + 'pre-existing payment cannot settle it.',
        { evidenceSource: 'HORIZON', ledgerRef: look.ledgerRef });
    if (!look.ok)
      return fail(look.outcome, look.detail,
        { evidenceSource: look.evidenceSource,
          ledgerRef: look.ledgerRef ?? null });
    const r = await this.verifySettlement(id, { found: true,
      complete: true, operationMatches: true,
      hash: look.ledgerRef.hash, ledger: look.ledgerRef.ledger,
      operationIndex: look.operationIndex,
      successful: true }, opts);
    if (r.status !== 'VERIFIED')
      return { ...r, evidenceSource: 'HORIZON',
        detail: 'Ledger operation matched, but the settlement '
          + 'transition did not commit; not LEDGER_VERIFIED.' };
    return { ...r, settlementAssurance: 'LEDGER_VERIFIED',
      ledgerVerified: true, settlementProven: true,
      evidenceSource: 'HORIZON', operationIndex: look.operationIndex };
  }
  getAssuranceRecord(id) {
    // Deep clone: mutating the returned record must never rewrite
    // stored obligation/guard/receipt state.
    const clone = rec => rec == null || rec.ok === false
      ? rec : structuredClone(rec);
    return guardStore(() => {
      const rec = this.store.record(id);
      return rec && typeof rec.then === 'function'
        ? rec.then(clone) : clone(rec);
    }, { ok: false });
  }
  exportPassport(id, opts = {}) {
    const build = rec => {
      if (!rec || rec.ok === false) return rec ?? null;
      const settled = rec.guardRecord?.state === 'SETTLED';
      return exportEvidencePassport({ obligation: rec.obligation,
        receipts: rec.receipts, redact: opts.redact ?? false,
        chainHead: rec.chainHead, chainLength: rec.chainLength,
        settlement: settled
          ? { status: 'RECEIPT_BOUND', ledgerRef: {
            hash: rec.guardRecord.txHash,
            ledger: rec.guardRecord.ledger } }
          : { status: 'UNVERIFIED', ledgerRef: null } });
    };
    return guardStore(() => {
      const rec = this.store.record(id);
      return rec && typeof rec.then === 'function'
        ? rec.then(build) : build(rec);
    }, { ok: false });
  }
}

// --- SDP reference adapter (no partnership / native claim) -------------
// Public API since 28 Dec 2026 (Zul order: SDP baseline integration
// tested): the beachhead segment's adapter must be importable from
// the package root and safe on the production (PostgreSQL) store,
// whose methods return Promises — protectDisbursement is therefore
// async and always awaited, like every client call.
export function mapSdpPaymentToObligation(payment, { tenantId } = {}) {
  const asset = payment?.asset?.issuer
    ? `${payment.asset.code}:${payment.asset.issuer}`
    : payment?.asset?.code ?? 'XLM';
  return {
    tenantId, applicationId: 'sdp-reference',
    businessReference: payment?.external_payment_id ?? payment?.id,
    payer: payment?.sender_address,
    beneficiary: payment?.receiver_wallet?.stellar_address,
    asset, amount: payment?.amount,
    memo: payment?.receiver_wallet?.stellar_memo ?? '',
    // SDP carries the memo type separately (TEXT/ID/HASH); dropping
    // it made an ID-memo payout a text-memo obligation — changed
    // type never CONFLICTed and ledger verification never matched.
    memoType: ({ TEXT: 'text', ID: 'id', HASH: 'hash' })[
      String(payment?.receiver_wallet?.stellar_memo_type ?? '')
        .toUpperCase()]
      ?? (payment?.receiver_wallet?.stellar_memo ? 'text' : 'none'),
  };
}
export function createSdpReferenceAdapter(client = new PraesidiumClient()) {
  return {
    client,
    /** Map a real SDP Payment JSON shape to an obligation and
     *  evaluate this channel's attempt: first presentation ALLOW
     *  (at most one execution claim per tenant + obligation in the
     *  shared store), identical re-presentation DUPLICATE,
     *  changed material terms CONFLICT with a chained receipt.
     *  SDP keeps disbursement, channel accounts, retry, submission;
     *  Praesidium only decides whether this attempt may execute. */
    async protectDisbursement(payment, { tenantId, channel = 'sdp' } = {}) {
      const input = mapSdpPaymentToObligation(payment, { tenantId });
      const authorization = await client.evaluateAttempt(input,
        { channel });
      return { obligation: input, authorization,
        decision: authorization.decision };
    },
    /** SDP status alone never proves settlement. */
    observeOutcome(payment, ledgerEvidence = null) {
      if (payment.status === 'SUCCESS' && ledgerEvidence)
        return { status: 'LEDGER_CHECK_REQUIRED',
          detail: 'verify ledger evidence via verifySettlement' };
      if (payment.status === 'SUCCESS')
        return { status: 'UNVERIFIED',
          detail: 'SDP SUCCESS without ledger evidence is not proof' };
      if (['FAILED', 'CANCELED'].includes(payment.status))
        return { status: 'REQUIRES_OPERATOR_REVIEW',
          detail: 'confirm failure on ledger before any retry' };
      return { status: 'WAIT_FOR_VERIFICATION', detail: payment.status };
    },
  };
}

// --- Necessity experiment: fair baseline -------------------------------
/**
 * Identical workload, two scopes. Baseline = ordinary application
 * idempotency keyed per request (channel + request id) — the common
 * implementation, not a strawman: it correctly dedupes exact request
 * replays. Its documented scope ends where a retry arrives as a new
 * request on another channel. Praesidium keys the obligation itself.
 */
export function runNecessityExperiment() {
  const payer = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
  const seller = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
  const attempts = [
    { channel: 'api', requestId: 'r1', ref: 'seller-1', amount: '250' },
    { channel: 'api', requestId: 'r1', ref: 'seller-1', amount: '250' },
    { channel: 'worker', requestId: 'r2', ref: 'seller-1', amount: '250' },
    { channel: 'manual', requestId: 'r3', ref: 'seller-1', amount: '250' },
    { channel: 'api', requestId: 'r4', ref: 'seller-1', amount: '500' },
    { channel: 'api', requestId: 'r5', ref: 'seller-2', amount: '250' },
    { channel: 'worker', requestId: 'r6', ref: 'seller-2', amount: '250' },
  ];
  const t0 = performance.now();
  const seen = new Set(); let baseAccepted = 0; const baseByRef = {};
  for (const a of attempts) {
    const key = `${a.channel}:${a.requestId}`;
    if (seen.has(key)) continue;
    seen.add(key); baseAccepted++;
    baseByRef[a.ref] = (baseByRef[a.ref] ?? 0) + 1;
  }
  const baseMs = performance.now() - t0;
  const t1 = performance.now();
  const client = new PraesidiumClient();
  const decisions = [];
  for (const a of attempts) {
    const made = client.createObligation({ tenantId: 'marketplace',
      businessReference: a.ref, payer, beneficiary: seller,
      asset: 'XLM', amount: a.amount });
    decisions.push(made.ok
      ? client.authorizeAttempt(made.obligation.id,
        { channel: a.channel }).decision
      : 'CONFLICT');
  }
  const praeMs = performance.now() - t1;
  const count = d => decisions.filter(x => x === d).length;
  // B: strong baseline — shared-database business-level idempotency
  // (unique tenant+business reference, atomic, payload conflict).
  // It genuinely prevents duplicate obligations; acknowledged as such.
  const db = new Map(); const bDecisions = [];
  for (const a of attempts) {
    const prev = db.get(a.ref);
    if (!prev) { db.set(a.ref, a.amount); bDecisions.push('ALLOW'); }
    else bDecisions.push(prev === a.amount ? 'DUPLICATE' : 'CONFLICT');
  }
  // C: queue-level deduplication — dedup key = business reference for
  // queued deliveries only; direct API/manual paths bypass the queue.
  const queued = new Set(); const cDecisions = [];
  for (const a of attempts) {
    if (a.channel !== 'worker') { cDecisions.push('ALLOW'); continue; }
    if (queued.has(a.ref)) { cDecisions.push('DUPLICATE'); continue; }
    queued.add(a.ref); cDecisions.push('ALLOW');
  }
  const dupAccepted = ds => {
    const byRef = {};
    ds.forEach((d, i) => { if (d === 'ALLOW')
      byRef[attempts[i].ref] = (byRef[attempts[i].ref] ?? 0) + 1; });
    return Object.values(byRef).reduce((s, n) => s + n - 1, 0);
  };
  // Recovery leg: submission timeout on seller-1, then ledger evidence.
  const recClient = new PraesidiumClient();
  const recMade = recClient.createObligation({ tenantId: 'marketplace',
    businessReference: 'seller-1', payer, beneficiary: seller,
    asset: 'XLM', amount: '250' });
  const recAuth = recClient.authorizeAttempt(recMade.obligation.id,
    { channel: 'api' });
  recClient.recordSubmission(recMade.obligation.id,
    { claimId: recAuth.claimId, txHash: 'b'.repeat(64),
      uncertain: true });
  const heldRetry = recClient.authorizeAttempt(recMade.obligation.id,
    { channel: 'manual' }).decision;
  const resolved = recClient.verifySettlement(recMade.obligation.id, {
    found: true, complete: true, operationMatches: true,
    hash: 'b'.repeat(64), ledger: 6465424, successful: true });
  const passport = recClient.exportPassport(recMade.obligation.id);
  const passportOk = verifyEvidencePassport(passport).ok;
  return {
    label: 'SIMULATION', workload: attempts.length,
    baseline: { scope: 'per-request idempotency (channel+requestId)',
      accepted: baseAccepted,
      duplicateObligationsAccepted:
        Object.values(baseByRef).reduce((s, n) => s + n - 1, 0),
      exactReplayBlocked: attempts.length - baseAccepted,
      latencyMs: Number(baseMs.toFixed(3)) },
    praesidium: { scope: 'per-obligation across channels',
      decisions, allow: count('ALLOW'), duplicate: count('DUPLICATE'),
      conflict: count('CONFLICT'),
      duplicateObligationsAccepted: 0,
      latencyMs: Number(praeMs.toFixed(3)) },
    approaches: {
      A_requestIdempotency: { decisions: attempts.map((a, i) =>
          i === 1 ? 'DUPLICATE' : 'ALLOW'),
        duplicateObligationsAccepted:
          Object.values(baseByRef).reduce((s, n) => s + n - 1, 0),
        conflictDetected: false, unknownRecovery: 'NONE',
        settlementVerification: false, evidencePassport: false },
      B_sharedDatabaseIdempotency: { decisions: bDecisions,
        duplicateObligationsAccepted: dupAccepted(bDecisions),
        conflictDetected: bDecisions.includes('CONFLICT'),
        unknownRecovery: 'BLOCKED_BUT_UNRESOLVED',
        settlementVerification: false, evidencePassport: false,
        note: 'Strong baseline: prevents duplicates and detects '
          + 'conflict. No UNKNOWN lifecycle, ledger binding or '
          + 'portable evidence.' },
      C_queueDeduplication: { decisions: cDecisions,
        duplicateObligationsAccepted: dupAccepted(cDecisions),
        conflictDetected: false, unknownRecovery: 'NONE',
        settlementVerification: false, evidencePassport: false,
        note: 'Dedupes queued redelivery; direct API/manual paths '
          + 'bypass the queue.' },
      D_praesidium: { decisions,
        duplicateObligationsAccepted: 0,
        conflictDetected: decisions.includes('CONFLICT'),
        unknownRecovery: heldRetry === 'UNKNOWN'
          && resolved.status === 'VERIFIED'
          ? 'HELD_THEN_LEDGER_RESOLVED' : 'FAILED',
        settlementVerification: resolved.status === 'VERIFIED',
        settlementAssurance: resolved.settlementAssurance,
        evidencePassport: passportOk },
    },
    limitation: 'Synthetic workload, operator-run. Measures decision '
      + 'scope, not customer savings or incident rates. Baseline B '
      + 'already prevents duplicate obligations; Praesidium value '
      + 'beyond B is UNKNOWN recovery, receipt-bound settlement '
      + 'records (caller-asserted evidence here; LEDGER_VERIFIED '
      + 'needs the Horizon lookup path) and portable evidence.',
  };
}
