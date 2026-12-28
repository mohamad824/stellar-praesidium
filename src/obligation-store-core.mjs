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
  canonical: { tenantId: o.tenantId, obligationId: o.businessReference,
    sender: o.payer, destination: o.beneficiary, asset: o.asset,
    amountStroops: o.amountStroops, network: o.network, memo: o.memo,
    memoType: o.memoType ?? (o.memo ? 'text' : 'none') },
});
const STATUS_AFTER = { SETTLED: 'CONFIRMED',
  FAILED_CONFIRMED: 'FAILED', SAFE_TO_RETRY: 'VALIDATED',
  UNKNOWN: 'UNKNOWN', SUBMITTED: 'SUBMITTED', CANCELLED: 'CANCELLED',
  CLAIMED: 'AUTHORIZED' };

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
export function createInDoc(doc, obligation) {
  const existing = doc.obligations[obligation.id];
  if (existing) {
    return existing.payloadHash === obligation.payloadHash
      ? { ok: true, obligation: existing, idempotent: true }
      : { ok: false, code: 'OBLIGATION_CONFLICT',
        errors: ['same obligation id, different material details'] };
  }
  doc.obligations[obligation.id] = obligation;
  return { ok: true, obligation };
}
export function authorizeInDoc(doc, id, { channel = 'api',
  nowMs = Date.now() } = {}) {
  const o = doc.obligations[id];
  if (!o) return { decision: 'HOLD', code: 'OBLIGATION_NOT_FOUND' };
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
    state: d.record?.state ?? existing?.state ?? null, receipt };
}
export function transitionInDoc(doc, id, event, opts = {}) {
  const o = doc.obligations[id];
  if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND',
    decision: 'HOLD', reasonCode: 'OBLIGATION_NOT_FOUND' };
  const nowMs = opts.nowMs ?? Date.now();
  const existing = doc.records[id] ?? null;
  const t = transitionIntent(existing, event, { ...opts, nowMs });
  if (t.ok && t.record) doc.records[id] = t.record;
  const receipt = appendReceipt(doc, { intentId: id,
    canonicalPayloadHash: existing?.canonicalPayloadHash ?? o.payloadHash,
    decision: t.decision, reasonCode: t.reasonCode,
    channel: opts.channel ?? null, evidenceRefs: t.evidenceRefs ?? [],
    ledgerRef: t.ledgerRef ?? null, timestampMs: nowMs });
  if (t.ok && t.record) {
    o.status = STATUS_AFTER[t.record.state] ?? o.status;
    if (t.ledgerRef && !o.settlementRefs.some(
      r => r.hash === t.ledgerRef.hash && r.ledger === t.ledgerRef.ledger))
      o.settlementRefs.push(t.ledgerRef);
  }
  return { ok: t.ok, decision: t.decision, reasonCode: t.reasonCode,
    recoveryOutcome: t.recoveryOutcome ?? null,
    state: t.record?.state ?? existing?.state ?? null, receipt };
}
export const recordOf = (doc, id) => doc.obligations[id]
  ? { obligation: doc.obligations[id],
      guardRecord: doc.records[id] ?? null,
      receipts: doc.chain.filter(r => r.intentId === id),
      chainHead: doc.chain[doc.chain.length - 1]?.receiptHash ?? null,
      chainLength: doc.chain.length }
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
  const stored = doc.obligations[candidate.id];
  if (!stored) {
    doc.obligations[candidate.id] = candidate;
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: true, obligation: candidate };
  }
  if (stored.payloadHash === candidate.payloadHash)
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: false, obligation: stored };
  if (stored.expiresAtMs != null && nowMs >= stored.expiresAtMs)
    return { ...authorizeInDoc(doc, candidate.id, { channel, nowMs }),
      created: false, obligation: stored };
  // Changed terms on a known obligation: decide against the stored
  // terms (or the live claim record when one exists) so the
  // CONFLICT and its conflictFields come from the shared reducer.
  const existing = doc.records[candidate.id] ?? {
    canonical: canonOf(stored).canonical, state: 'CLAIMED',
    generation: 0 };
  const d = decideIntent(existing, canonOf(candidate),
    { channel, nowMs });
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
    created: false, obligation: stored, receipt };
}

export class MemoryObligationStore {
  constructor() { this.doc = emptyDoc(); this.isAsync = false;
    brandCapability(this, { scope: 'in-process-memory' }); }
  create(o) { return createInDoc(this.doc, o); }
  get(id) { return this.doc.obligations[id] ?? null; }
  updateStatus(id, status) { const o = this.get(id);
    if (o) o.status = status; return o; }
  authorize(id, opts) { return authorizeInDoc(this.doc, id, opts); }
  evaluate(candidate, opts) {
    return evaluateInDoc(this.doc, candidate, opts); }
  transition(id, event, opts) {
    return transitionInDoc(this.doc, id, event, opts); }
  record(id) { return recordOf(this.doc, id); }
  receipts() { return [...this.doc.chain]; }
}

