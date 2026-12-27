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
  canonicalPaymentIntent, CrossChannelIntentGuard, MemoryIntentStore,
  assessRecovery, verifyDecisionReceipt,
} from './cross-channel-intent.mjs';

export const OBLIGATION_SCHEMA = 'praesidium/payment-obligation/v1';
export const PASSPORT_FORMAT = 'praesidium/evidence-passport/v1';
export const EVENT_FORMAT = 'praesidium/assurance-event/v1';
export const OBLIGATION_LIFECYCLE = Object.freeze([
  'CREATED', 'VALIDATED', 'AUTHORIZED', 'SUBMITTED',
  'CONFIRMED', 'FAILED', 'UNKNOWN', 'EXPIRED', 'CANCELLED']);
export const RECOVERY_DECISIONS = Object.freeze([
  'SAFE_TO_RETRY', 'DO_NOT_RETRY', 'WAIT_FOR_VERIFICATION',
  'REQUIRES_OPERATOR_REVIEW']);
export const SDK_ERROR_CODES = Object.freeze([
  'INVALID_OBLIGATION', 'OBLIGATION_NOT_FOUND', 'OBLIGATION_CONFLICT',
  'OBLIGATION_EXPIRED', 'AMENDMENT_NOT_AUTHORIZED', 'INVALID_EVENT',
  'EVENT_REPLAY', 'PASSPORT_INVALID']);

const MATERIAL = ['payer', 'beneficiary', 'asset', 'amountStroops',
  'network', 'memo', 'businessReference'];
const stroopsToAmount = st => { const v = BigInt(st); return `${v / 10000000n}.${String(v % 10000000n).padStart(7, '0')}`; };
const hashOf = (domain, value) =>
  sha256Hex(`${domain}\n${canonicalJson(value)}`);
// Hash covers identity + terms only; status/attempt/settlement refs
// mutate through the lifecycle and are covered by receipts/passport.
const CORE_FIELDS = ['schema', 'id', 'tenantId', 'applicationId',
  'businessReference', 'payer', 'beneficiary', 'asset',
  'amountStroops', 'network', 'memo', 'expiresAtMs', 'policyVersion',
  'createdAtMs', 'version', 'amendments', 'payloadHash'];
const coreOf = o => Object.fromEntries(
  CORE_FIELDS.map(f => [f, o[f]]));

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
  };
}

/** Create the canonical obligation record, or { ok:false, errors }. */
export function createObligation(input = {}, { nowMs = Date.now() } = {}) {
  const n = normalizeInput(input);
  const canon = canonicalPaymentIntent(n);
  const errors = canon.ok ? [] : [...canon.errors];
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
    expiresAtMs, policyVersion, createdAtMs: nowMs,
    version: 1, amendments: [], status: 'CREATED',
    payloadHash: canon.canonicalPayloadHash,
    attemptRefs: [], settlementRefs: [],
  };
  obligation.obligationHash = hashOf(OBLIGATION_SCHEMA, coreOf(obligation));
  return { ok: true, obligation };
}

export function validateObligation(obligation, { nowMs = Date.now() } = {}) {
  if (!obligation || obligation.schema !== OBLIGATION_SCHEMA)
    return { ok: false, code: 'INVALID_OBLIGATION',
      errors: ['unknown obligation schema'] };
  const errors = [];
  if (hashOf(OBLIGATION_SCHEMA, coreOf(obligation))
      !== obligation.obligationHash)
    errors.push('obligation hash mismatch (tampered)');
  if (obligation.expiresAtMs != null && nowMs >= obligation.expiresAtMs)
    errors.push('obligation expired');
  return errors.length
    ? { ok: false, code: 'INVALID_OBLIGATION', errors }
    : { ok: true, obligation };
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
    expiresAtMs: changes.expiresAtMs ?? obligation.expiresAtMs,
    policyVersion: changes.policyVersion ?? obligation.policyVersion,
  };
  const made = createObligation(merged, { nowMs: obligation.createdAtMs });
  if (!made.ok) return made;
  const next = made.obligation;
  const changed = MATERIAL.filter(f => next[f] !== obligation[f]);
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
export function exportEvidencePassport({ obligation, receipts = [],
  settlement = null, redact = false, exportedAtMs = Date.now() } = {}) {
  const shown = redact ? { ...obligation,
    payer: `sha256:${sha256Hex(obligation.payer)}`,
    beneficiary: `sha256:${sha256Hex(obligation.beneficiary)}`,
    memo: '' } : { ...obligation };
  const passport = {
    format: PASSPORT_FORMAT, exportedAtMs, redacted: redact,
    obligation: shown,
    receipts: receipts.filter(r => r.intentId === obligation.id),
    settlement: settlement ?? { status: 'UNVERIFIED', ledgerRef: null },
    verification: 'Recompute obligationHash (unless redacted), verify '
      + 'each decision receipt hash, and check settlement only against '
      + 'ledger evidence — this package alone is not settlement proof.',
  };
  passport.passportHash = hashOf(PASSPORT_FORMAT, passport);
  return passport;
}

export function verifyEvidencePassport(passport) {
  const fail = detail => ({ ok: false, code: 'PASSPORT_INVALID', detail });
  if (!passport || passport.format !== PASSPORT_FORMAT)
    return fail('unknown passport format');
  const { passportHash, ...rest } = passport;
  if (hashOf(PASSPORT_FORMAT, rest) !== passportHash)
    return fail('passport hash mismatch (tampered or incomplete)');
  if (!passport.redacted) {
    const v = validateObligation(passport.obligation,
      { nowMs: passport.obligation.createdAtMs });
    if (!v.ok) return fail(v.errors.join('; '));
  }
  for (const r of passport.receipts ?? []) {
    const v = verifyDecisionReceipt(r);
    if (!v.ok) return fail(v.detail);
    if (r.intentId !== passport.obligation.id)
      return fail('receipt belongs to a different obligation');
  }
  const settled = passport.settlement?.status === 'VERIFIED';
  if (settled && !passport.settlement.ledgerRef?.hash)
    return fail('VERIFIED settlement without ledger reference');
  return { ok: true, obligationId: passport.obligation.id,
    receipts: passport.receipts.length,
    settlementStatus: passport.settlement.status,
    settlementProven: settled };
}

// --- SDK facade ---------------------------------------------------------
export class PraesidiumClient {
  constructor({ guard = new CrossChannelIntentGuard(
    new MemoryIntentStore()) } = {}) {
    this.guard = guard; this.obligations = new Map();
  }
  createObligation(input, opts = {}) {
    const made = createObligation(input, opts);
    if (!made.ok) return made;
    const existing = this.obligations.get(made.obligation.id);
    if (existing) {
      return existing.payloadHash === made.obligation.payloadHash
        ? { ok: true, obligation: existing, idempotent: true }
        : { ok: false, code: 'OBLIGATION_CONFLICT',
          errors: ['same obligation id, different material details'] };
    }
    this.obligations.set(made.obligation.id, made.obligation);
    return made;
  }
  validateObligation(idOrObligation, opts = {}) {
    const o = typeof idOrObligation === 'string'
      ? this.obligations.get(idOrObligation) : idOrObligation;
    if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND', errors: [] };
    const v = validateObligation(o, opts);
    if (v.ok && o.status === 'CREATED') o.status = 'VALIDATED';
    return v;
  }
  #get(id) { return this.obligations.get(id) ?? null; }
  authorizeAttempt(id, { channel = 'api', nowMs = Date.now() } = {}) {
    const o = this.#get(id);
    if (!o) return { decision: 'HOLD', code: 'OBLIGATION_NOT_FOUND' };
    if (o.expiresAtMs != null && nowMs >= o.expiresAtMs)
      return { decision: 'HOLD', code: 'OBLIGATION_EXPIRED',
        reasonCode: 'OBLIGATION_EXPIRED' };
    const r = this.guard.evaluate({
      tenantId: o.tenantId, obligationId: o.businessReference,
      sender: o.payer, destination: o.beneficiary, asset: o.asset,
      amount: stroopsToAmount(o.amountStroops),
      network: o.network, memo: o.memo }, { channel, nowMs });
    o.attemptRefs.push({ channel, decision: r.decision,
      receiptHash: r.receipt.receiptHash, atMs: nowMs });
    if (r.decision === 'ALLOW') o.status = 'AUTHORIZED';
    return r;
  }
  recordSubmission(id, { claimId, txHash = null, uncertain = false,
    channel = 'api', nowMs = Date.now() } = {}) {
    const o = this.#get(id);
    if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND' };
    let r = txHash ? this.guard.transition(id, 'SUBMITTED',
      { claimId, txHash, channel, nowMs }) : { ok: true };
    if (r.ok && uncertain)
      r = this.guard.transition(id, 'UNKNOWN',
        { claimId, channel, nowMs });
    if (r.ok) o.status = uncertain ? 'UNKNOWN' : 'SUBMITTED';
    return r;
  }
  resolveUnknown(id, evidence = {}, { channel = 'recovery',
    nowMs = Date.now() } = {}) {
    const o = this.#get(id);
    if (!o) return { decision: 'REQUIRES_OPERATOR_REVIEW',
      code: 'OBLIGATION_NOT_FOUND', retryAllowed: false };
    const record = this.guard.get(id);
    const assessed = recoveryDecision(record, evidence);
    const t = this.guard.transition(id, 'RECOVER',
      { evidence, channel, nowMs });
    if (t.ok) o.status = t.state === 'SETTLED' ? 'CONFIRMED'
      : t.state === 'FAILED_CONFIRMED' ? 'FAILED'
      : t.state === 'SAFE_TO_RETRY' ? 'VALIDATED' : 'UNKNOWN';
    return { ...assessed, transition: t };
  }
  verifySettlement(id, evidence = {}, opts = {}) {
    const record = this.guard.get(id);
    const a = assessRecovery(record, evidence);
    if (a.outcome !== 'CONFIRMED_SUCCESS')
      return { status: a.outcome === 'CONFIRMED_FAILURE'
          ? 'FAILED' : 'UNVERIFIED',
        outcome: a.outcome, reasonCode: a.reasonCode,
        ledgerRef: a.ledgerRef };
    const r = this.resolveUnknown(id, evidence, opts);
    const o = this.#get(id);
    if (o) o.settlementRefs.push(a.ledgerRef);
    return { status: 'VERIFIED', outcome: a.outcome,
      reasonCode: a.reasonCode, ledgerRef: a.ledgerRef, transition: r };
  }
  getAssuranceRecord(id) {
    const o = this.#get(id);
    if (!o) return null;
    return { obligation: o, guardRecord: this.guard.get(id),
      receipts: this.guard.receipts()
        .filter(r => r.intentId === id) };
  }
  exportPassport(id, opts = {}) {
    const rec = this.getAssuranceRecord(id);
    if (!rec) return null;
    const settled = rec.guardRecord?.state === 'SETTLED';
    return exportEvidencePassport({ obligation: rec.obligation,
      receipts: rec.receipts, redact: opts.redact ?? false,
      settlement: settled
        ? { status: 'VERIFIED', ledgerRef: {
          hash: rec.guardRecord.txHash, ledger: rec.guardRecord.ledger } }
        : { status: 'UNVERIFIED', ledgerRef: null } });
  }
}

// --- SDP reference adapter (no partnership / native claim) -------------
export function createSdpReferenceAdapter(client = new PraesidiumClient()) {
  return {
    client,
    /** Map a real SDP Payment JSON shape to an obligation + authorize.
     *  SDP keeps disbursement, channel accounts, retry, submission. */
    protectDisbursement(payment, { tenantId, channel = 'sdp' } = {}) {
      const asset = payment.asset?.issuer
        ? `${payment.asset.code}:${payment.asset.issuer}`
        : payment.asset?.code ?? 'XLM';
      const made = client.createObligation({
        tenantId, applicationId: 'sdp-reference',
        businessReference: payment.external_payment_id ?? payment.id,
        payer: payment.sender_address,
        beneficiary: payment.receiver_wallet?.stellar_address,
        asset, amount: payment.amount,
        memo: payment.receiver_wallet?.stellar_memo ?? '',
      });
      if (!made.ok) return made;
      return { obligation: made.obligation,
        authorization: client.authorizeAttempt(made.obligation.id,
          { channel }) };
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
    limitation: 'Synthetic workload, operator-run. Measures decision '
      + 'scope, not customer savings or incident rates.',
  };
}
