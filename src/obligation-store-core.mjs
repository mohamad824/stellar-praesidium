// Browser-safe obligation store core (split out 28 Dec 2026): the
// shared document semantics (registry + claim record + decision
// receipt chain in one atomic section) and the in-process memory
// store. File and PostgreSQL stores live in
// src/obligation-store.mjs (Node-only) and reuse these exact
// semantics, so coordination scope differs but decisions never do.
// No platform imports: PraesidiumClient on the memory store runs
// identically in Node and the browser.
import { GENESIS_HASH } from './chain.mjs';
import { decideIntent, transitionIntent, sealDecisionReceipt }
  from './cross-channel-intent.mjs';
import { brandCapability } from './capability.mjs';

export const canonOf = o => ({
  intentId: o.id, canonicalPayloadHash: o.payloadHash,
  applicationId: o.applicationId ?? 'default',
  canonical: { tenantId: o.tenantId, obligationId: o.businessReference,
    sender: o.payer, destination: o.beneficiary, asset: o.asset,
    amountStroops: o.amountStroops, network: o.network, memo: o.memo,
    memoType: o.memoType ?? (o.memo ? 'text' : 'none') },
});
const STATUS_AFTER = { SETTLED: 'CONFIRMED',
  FAILED_CONFIRMED: 'FAILED', SAFE_TO_RETRY: 'VALIDATED',
  UNKNOWN: 'UNKNOWN', SUBMITTED: 'SUBMITTED', CANCELLED: 'CANCELLED',
  CLAIMED: 'AUTHORIZED' };

// A stored obligation that lacks its material terms must never
// authorize: a malformed record inserted directly into the store
// previously received ALLOW with no payer/beneficiary/amount bound
// (master upgrade audit 28 Dec 2026). Fail closed everywhere.
const HEX64 = /^[0-9a-f]{64}$/;
export const wellFormedObligation = o => !!o
  && typeof o.id === 'string' && o.id.length > 0
  && typeof o.tenantId === 'string' && o.tenantId.length > 0
  && typeof o.businessReference === 'string'
  && o.businessReference.length > 0
  && typeof o.payer === 'string' && o.payer.length > 0
  && typeof o.beneficiary === 'string' && o.beneficiary.length > 0
  && typeof o.asset === 'string' && o.asset.length > 0
  && typeof o.amountStroops === 'string'
  && /^[1-9]\d*$/.test(o.amountStroops)
  && HEX64.test(String(o.payloadHash ?? ''))
  && Array.isArray(o.attemptRefs) && Array.isArray(o.settlementRefs);

// One ledger operation settles exactly one obligation. The same
// hash+operationIndex already bound to a SETTLED record under a
// different obligation refuses the second settlement; when either
// side lacks an operation index the hash alone is the binding
// (conservative: a multi-operation transaction must supply the
// index to settle more than one obligation from it).
export const settlementAlreadyBound = (records, selfId, ledgerRef) => {
  if (!ledgerRef?.hash) return null;
  const hash = String(ledgerRef.hash).toLowerCase();
  for (const r of records) {
    if (!r || r.intentId === selfId || r.state !== 'SETTLED') continue;
    if (String(r.txHash ?? '').toLowerCase() !== hash) continue;
    const a = r.operationIndex ?? null;
    const b = ledgerRef.operationIndex ?? null;
    if (a == null || b == null || a === b) return r.intentId;
  }
  return null;
};

// --- Shared document semantics (memory + file) ------------------------
export function emptyDoc() { return { obligations: {}, records: {}, chain: [] }; }
export function appendReceipt(doc, fields) {
  const prev = doc.chain[doc.chain.length - 1] ?? null;
  const receipt = sealDecisionReceipt(
    { ...fields, seq: prev ? prev.seq + 1 : 0 },
    prev ? prev.receiptHash : GENESIS_HASH);
  doc.chain.push(receipt);
  return receipt;
}
// applicationId namespace enforcement (intentId derivation is
// unchanged for stored-record/Rust parity): the same tenant +
// business reference under a different application is a CONFLICT,
// never an idempotent hit on the first application's obligation.
export const applicationIdOf = o => o?.applicationId ?? 'default';
export const sameApplication = (a, b) =>
  applicationIdOf(a) === applicationIdOf(b);

export function createInDoc(doc, obligation) {
  if (!wellFormedObligation(obligation))
    return { ok: false, code: 'MALFORMED_OBLIGATION',
      errors: ['obligation lacks material terms; refusing fail-closed'] };
  const existing = doc.obligations[obligation.id];
  if (existing) {
    return existing.payloadHash === obligation.payloadHash
        && sameApplication(existing, obligation)
      ? { ok: true, obligation: structuredClone(existing),
          idempotent: true }
      : { ok: false, code: 'OBLIGATION_CONFLICT',
        errors: [sameApplication(existing, obligation)
          ? 'same obligation id, different material details'
          : 'same obligation id under a different applicationId namespace'] };
  }
  doc.obligations[obligation.id] = structuredClone(obligation);
  return { ok: true, obligation: structuredClone(obligation) };
}
export function authorizeInDoc(doc, id, { channel = 'api',
  nowMs = Date.now() } = {}) {
  const o = doc.obligations[id];
  if (!o) return { decision: 'HOLD', code: 'OBLIGATION_NOT_FOUND' };
  if (!wellFormedObligation(o))
    return { decision: 'HOLD', code: 'MALFORMED_OBLIGATION',
      reasonCode: 'MALFORMED_OBLIGATION' };
  if (o.expiresAtMs != null && nowMs >= o.expiresAtMs)
    return { decision: 'HOLD', code: 'OBLIGATION_EXPIRED',
      reasonCode: 'OBLIGATION_EXPIRED' };
  const existing = doc.records[id] ?? null;
  const d = decideIntent(existing, canonOf(o), { channel, nowMs });
  if (d.record) doc.records[id] = d.record;
  const receipt = appendReceipt(doc, { intentId: id,
    canonicalPayloadHash: o.payloadHash, decision: d.decision,
    reasonCode: d.reasonCode, channel,
    conflictFields: d.conflictFields ?? [],
    ledgerRef: d.ledgerRef ?? null, timestampMs: nowMs });
  o.attemptRefs.push({ channel, decision: d.decision,
    receiptHash: receipt.receiptHash, atMs: nowMs });
  if (d.decision === 'ALLOW') o.status = 'AUTHORIZED';
  return { decision: d.decision, reasonCode: d.reasonCode,
    intentId: id, canonicalPayloadHash: o.payloadHash,
    conflictFields: d.conflictFields ?? [],
    claimId: d.claimId ?? null, generation: d.generation ?? null,
    state: d.record?.state ?? existing?.state ?? null,
    receipt: structuredClone(receipt) };
}
export function transitionInDoc(doc, id, event, opts = {}) {
  const o = doc.obligations[id];
  if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND',
    decision: 'HOLD', reasonCode: 'OBLIGATION_NOT_FOUND' };
  const nowMs = opts.nowMs ?? Date.now();
  const existing = doc.records[id] ?? null;
  let t = transitionIntent(existing, event, { ...opts, nowMs });
  // Settlement uniqueness: the same ledger operation cannot settle
  // a second obligation (identical terms, different reference).
  // Refused inside the same atomic section, receipt chained, state
  // held UNKNOWN for operator reconciliation — never SETTLED twice.
  if (t.ok && t.record?.state === 'SETTLED' && t.ledgerRef) {
    const boundTo = settlementAlreadyBound(
      Object.values(doc.records), id, t.ledgerRef);
    if (boundTo)
      t = { ok: false, decision: 'UNKNOWN',
        reasonCode: 'SETTLEMENT_ALREADY_BOUND_TO_OTHER_OBLIGATION',
        recoveryOutcome: t.recoveryOutcome ?? null,
        evidenceRefs: t.evidenceRefs ?? [], ledgerRef: t.ledgerRef,
        record: null, boundTo };
  }
  if (t.ok && t.record) doc.records[id] = t.record;
  const receipt = appendReceipt(doc, { intentId: id,
    canonicalPayloadHash: existing?.canonicalPayloadHash ?? o.payloadHash,
    decision: t.decision, reasonCode: t.reasonCode,
    channel: opts.channel ?? null, evidenceRefs: t.evidenceRefs ?? [],
    ledgerRef: t.ledgerRef ?? null, timestampMs: nowMs });
  if (t.ok && t.record) {
    o.status = STATUS_AFTER[t.record.state] ?? o.status;
    // Only a committed settlement binds a settlement reference;
    // UNKNOWN/PENDING evidence must not masquerade as one.
    if (t.record.state === 'SETTLED' && t.ledgerRef
        && Array.isArray(o.settlementRefs)
        && !o.settlementRefs.some(
          r => r.hash === t.ledgerRef.hash
            && r.ledger === t.ledgerRef.ledger
            && (r.operationIndex ?? null)
              === (t.ledgerRef.operationIndex ?? null)))
      o.settlementRefs.push(t.ledgerRef);
  }
  return { ok: t.ok, decision: t.decision, reasonCode: t.reasonCode,
    recoveryOutcome: t.recoveryOutcome ?? null,
    ...(t.boundTo ? { boundTo: t.boundTo } : {}),
    state: t.record?.state ?? existing?.state ?? null,
    receipt: structuredClone(receipt) };
}
// Deep-cloned snapshot: mutating a returned assurance record must
// never rewrite the stored obligation/guard record/receipts.
export const recordOf = (doc, id) => doc.obligations[id]
  ? structuredClone({ obligation: doc.obligations[id],
      guardRecord: doc.records[id] ?? null,
      receipts: doc.chain.filter(r => r.intentId === id),
      chainHead: doc.chain[doc.chain.length - 1]?.receiptHash ?? null,
      chainLength: doc.chain.length })
  : null;


/**
 * Evaluate one channel's re-presented attempt against the stored
 * obligation (28 Dec 2026). Operators receive attempt payloads per
 * channel, not just ids: the same obligation id with changed
 * material terms is a CONFLICT decision with a chained receipt —
 * never a silent rewrite, never a second ALLOW. First presentation
 * registers the obligation and authorizes in the same atomic
 * section; identical re-presentation is the ordinary authorize path
 * (ALLOW once, then DUPLICATE/UNKNOWN by state).
 */
export function evaluateInDoc(doc, candidate, { channel = 'api',
  nowMs = Date.now() } = {}) {
  if (!wellFormedObligation(candidate))
    return { decision: 'HOLD', code: 'MALFORMED_OBLIGATION',
      reasonCode: 'MALFORMED_OBLIGATION', created: false,
      obligation: null, receipt: null };
  const stored = doc.obligations[candidate.id];
  if (!stored) {
    doc.obligations[candidate.id] = structuredClone(candidate);
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: true, obligation: structuredClone(candidate) };
  }
  if (stored.payloadHash === candidate.payloadHash
      && sameApplication(stored, candidate))
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: false, obligation: structuredClone(stored) };
  if (stored.expiresAtMs != null && nowMs >= stored.expiresAtMs
      && sameApplication(stored, candidate))
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: false, obligation: structuredClone(stored) };
  // Changed terms on a known obligation: decide against the stored
  // terms (or the live claim record when one exists) so the
  // CONFLICT and its conflictFields come from the shared reducer.
  const existing = doc.records[candidate.id] ?? {
    canonical: canonOf(stored).canonical,
    applicationId: applicationIdOf(stored), state: 'CLAIMED',
    generation: 0 };
  let d = decideIntent(existing, canonOf(candidate),
    { channel, nowMs });
  if (!sameApplication(stored, candidate)
      && d.decision !== 'CONFLICT')
    d = { ...d, decision: 'CONFLICT', reasonCode: 'PAYLOAD_CHANGED',
      conflictFields: [...new Set(['applicationId',
        ...(d.conflictFields ?? [])])], record: null };
  const receipt = appendReceipt(doc, { intentId: candidate.id,
    canonicalPayloadHash: candidate.payloadHash,
    decision: d.decision, reasonCode: d.reasonCode, channel,
    conflictFields: d.conflictFields ?? [],
    ledgerRef: d.ledgerRef ?? null, timestampMs: nowMs });
  stored.attemptRefs.push({ channel, decision: d.decision,
    receiptHash: receipt.receiptHash, atMs: nowMs });
  return { decision: d.decision, reasonCode: d.reasonCode,
    intentId: candidate.id,
    canonicalPayloadHash: candidate.payloadHash,
    conflictFields: d.conflictFields ?? [], claimId: null,
    generation: null,
    state: doc.records[candidate.id]?.state ?? stored.status,
    created: false, obligation: structuredClone(stored),
    receipt: structuredClone(receipt) };
}

export class MemoryObligationStore {
  constructor() { this.doc = emptyDoc(); this.isAsync = false;
    brandCapability(this, { scope: 'in-process-memory' }); }
  create(o) { return createInDoc(this.doc, o); }
  get(id) { const o = this.doc.obligations[id] ?? null;
    return o == null ? null : structuredClone(o); }
  updateStatus(id, status) { const o = this.doc.obligations[id];
    if (o) o.status = status;
    return o == null ? null : structuredClone(o); }
  authorize(id, opts) { return authorizeInDoc(this.doc, id, opts); }
  evaluate(candidate, opts) {
    return evaluateInDoc(this.doc, candidate, opts); }
  transition(id, event, opts) {
    return transitionInDoc(this.doc, id, event, opts); }
  record(id) { return recordOf(this.doc, id); }
  receipts() { return structuredClone(this.doc.chain); }
}

