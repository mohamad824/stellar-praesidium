// Unified ObligationStore (master upgrade, 27 Dec 2026).
//
// One store owns BOTH the obligation registry and the execution-claim
// guard record + decision-receipt chain, in one atomic section per
// scope. This removes the previous split where PraesidiumClient kept
// obligations in a process-local Map while the guard could be durable
// elsewhere: a PostgreSQL configuration now makes the registry, the
// claim and the receipts durable together, and restart cannot lose
// UNKNOWN / SUBMITTED / CONFIRMED / FAILED lifecycle state.
//
// Honest scopes: memory = one process; file = one host (lockfile +
// atomic rename); PostgreSQL = shared database across instances
// (advisory locks + primary keys + one transaction per decision).
// None of these is proof of production HA. Store failure is
// fail-closed: callers get HOLD / STORE_UNAVAILABLE, never a silent
// fallback to memory and never a fabricated ALLOW.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, openSync, closeSync,
  unlinkSync, renameSync } from 'node:fs';
import { GENESIS_HASH } from './chain.mjs';
import { decideIntent, transitionIntent, sealDecisionReceipt,
  verifyDecisionChain } from './cross-channel-intent.mjs';
import { withTransaction, serializeOnClient }
  from './stores/postgres-store.mjs';
import { brandCapability } from './capability.mjs';
import { attachPoolErrorHandler } from './observability.mjs';

const canonOf = o => ({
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
function emptyDoc() { return { obligations: {}, records: {}, chain: [] }; }
function appendReceipt(doc, fields) {
  const prev = doc.chain[doc.chain.length - 1] ?? null;
  const receipt = sealDecisionReceipt(
    { ...fields, seq: prev ? prev.seq + 1 : 0 },
    prev ? prev.receiptHash : GENESIS_HASH);
  doc.chain.push(receipt);
  return receipt;
}
function createInDoc(doc, obligation) {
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
function authorizeInDoc(doc, id, { channel = 'api',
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
function transitionInDoc(doc, id, event, opts = {}) {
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
const recordOf = (doc, id) => doc.obligations[id]
  ? { obligation: doc.obligations[id],
      guardRecord: doc.records[id] ?? null,
      receipts: doc.chain.filter(r => r.intentId === id),
      chainHead: doc.chain[doc.chain.length - 1]?.receiptHash ?? null,
      chainLength: doc.chain.length }
  : null;

export class MemoryObligationStore {
  constructor() { this.doc = emptyDoc(); this.isAsync = false;
    brandCapability(this, { scope: 'in-process-memory' }); }
  create(o) { return createInDoc(this.doc, o); }
  get(id) { return this.doc.obligations[id] ?? null; }
  updateStatus(id, status) { const o = this.get(id);
    if (o) o.status = status; return o; }
  authorize(id, opts) { return authorizeInDoc(this.doc, id, opts); }
  transition(id, event, opts) {
    return transitionInDoc(this.doc, id, event, opts); }
  record(id) { return recordOf(this.doc, id); }
  receipts() { return [...this.doc.chain]; }
}

export class FileObligationStore {
  constructor(file) { this.file = file; this.isAsync = false;
    brandCapability(this, { persistent: true, durable: true,
      scope: 'single-host-file' }); }
  #load() {
    if (!existsSync(this.file)) return emptyDoc();
    const doc = JSON.parse(readFileSync(this.file, 'utf8'));
    if (!doc || typeof doc !== 'object' || !doc.obligations
        || !doc.records || !Array.isArray(doc.chain))
      throw new Error(`obligation store malformed (fail-closed): ${this.file}`);
    const v = verifyDecisionChain(doc.chain);
    if (!v.ok) throw new Error(
      `obligation decision chain invalid (fail-closed): ${v.detail}`);
    return doc;
  }
  #transact(fn) {
    const lock = `${this.file}.lock`, deadline = Date.now() + 10000;
    for (;;) {
      try { const fd = openSync(lock, 'wx'); closeSync(fd); break; }
      catch (e) {
        if (e.code !== 'EEXIST' || Date.now() > deadline) throw e;
        const until = Date.now() + 5; while (Date.now() < until);
      }
    }
    try {
      const doc = this.#load();
      const before = JSON.stringify(doc);
      const out = fn(doc);
      if (JSON.stringify(doc) !== before) {
        const tmp = `${this.file}.tmp-${process.pid}-${randomUUID()}`;
        writeFileSync(tmp, JSON.stringify(doc, null, 2));
        renameSync(tmp, this.file);
      }
      return out;
    } finally { try { unlinkSync(lock); } catch {} }
  }
  create(o) { return this.#transact(doc => createInDoc(doc,
    structuredClone(o))); }
  get(id) { return this.#load().obligations[id] ?? null; }
  updateStatus(id, status) { return this.#transact(doc => {
    const o = doc.obligations[id]; if (o) o.status = status;
    return o ?? null; }); }
  authorize(id, opts) {
    return this.#transact(doc => authorizeInDoc(doc, id, opts)); }
  transition(id, event, opts) {
    return this.#transact(doc => transitionInDoc(doc, id, event, opts)); }
  record(id) { return recordOf(this.#load(), id); }
  receipts() { return this.#load().chain; }
}

// --- PostgreSQL --------------------------------------------------------
export const POSTGRES_OBLIGATION_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS praesidium_obligations (
  obligation_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  business_reference TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  obligation JSONB NOT NULL,
  UNIQUE (tenant_id, business_reference)
);
CREATE TABLE IF NOT EXISTS praesidium_intents (
  intent_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  record JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS praesidium_decision_receipts (
  seq BIGINT PRIMARY KEY,
  prev_receipt_hash TEXT NOT NULL UNIQUE,
  receipt_hash TEXT NOT NULL UNIQUE,
  receipt JSONB NOT NULL
);`;
const lock = (q, key) =>
  q('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);

export class PostgresObligationStore {
  constructor(client, { logger = null } = {}) {
    this.client = client; this.isAsync = true;
    brandCapability(this, { persistent: true, shared: true,
      durable: true, async: true, scope: 'postgres-shared' });
    attachPoolErrorHandler(client, logger);
  }
  async init() {
    await withTransaction(this.client, async q => {
      await lock(q, 'praesidium_obligations_schema');
      await q(POSTGRES_OBLIGATION_SCHEMA_SQL);
    });
    return this;
  }
  async #obligation(q, id) {
    const { rows } = await q(
      'SELECT obligation FROM praesidium_obligations WHERE obligation_id = $1',
      [id]);
    return rows[0]?.obligation ?? null;
  }
  async #saveObligation(q, o) {
    await q(`INSERT INTO praesidium_obligations
        (obligation_id, tenant_id, business_reference, payload_hash,
         status, obligation) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (obligation_id) DO UPDATE SET
        status = EXCLUDED.status, obligation = EXCLUDED.obligation`,
      [o.id, o.tenantId, o.businessReference, o.payloadHash, o.status,
        JSON.stringify(o)]);
  }
  async #record(q, id) {
    const { rows } = await q(
      'SELECT record FROM praesidium_intents WHERE intent_id = $1', [id]);
    return rows[0]?.record ?? null;
  }
  async #saveRecord(q, r) {
    await q(`INSERT INTO praesidium_intents (intent_id, state, record)
        VALUES ($1,$2,$3)
      ON CONFLICT (intent_id) DO UPDATE SET
        state = EXCLUDED.state, record = EXCLUDED.record`,
      [r.intentId, r.state, JSON.stringify(r)]);
  }
  async #appendReceipt(q, fields) {
    const { rows } = await q(
      'SELECT receipt FROM praesidium_decision_receipts ORDER BY seq DESC LIMIT 1');
    const prev = rows[0]?.receipt ?? null;
    const receipt = sealDecisionReceipt(
      { ...fields, seq: prev ? prev.seq + 1 : 0 },
      prev ? prev.receiptHash : GENESIS_HASH);
    await q(`INSERT INTO praesidium_decision_receipts
        (seq, prev_receipt_hash, receipt_hash, receipt)
       VALUES ($1,$2,$3,$4)`,
      [receipt.seq, receipt.prevReceiptHash, receipt.receiptHash,
        JSON.stringify(receipt)]);
    return receipt;
  }
  /** Registry insert under the obligation lock; unique tenant+business
   *  reference is the database backstop against identity collision. */
  async create(o) {
    return withTransaction(this.client, async q => {
      await lock(q, `praesidium-intent:${o.id}`);
      const existing = await this.#obligation(q, o.id);
      if (existing) {
        return existing.payloadHash === o.payloadHash
          ? { ok: true, obligation: existing, idempotent: true }
          : { ok: false, code: 'OBLIGATION_CONFLICT',
            errors: ['same obligation id, different material details'] };
      }
      await this.#saveObligation(q, o);
      return { ok: true, obligation: o };
    });
  }
  async get(id) {
    return serializeOnClient(this.client,
      () => this.#obligation((t, p) => this.client.query(t, p), id));
  }
  async updateStatus(id, status) {
    return withTransaction(this.client, async q => {
      await lock(q, `praesidium-intent:${id}`);
      const o = await this.#obligation(q, id);
      if (!o) return null;
      o.status = status;
      await this.#saveObligation(q, o);
      return o;
    });
  }
  /** Obligation status + claim + receipt commit or roll back together. */
  async authorize(id, { channel = 'api', nowMs = Date.now() } = {}) {
    return withTransaction(this.client, async q => {
      await lock(q, `praesidium-intent:${id}`);
      await lock(q, 'praesidium-decision-chain');
      const o = await this.#obligation(q, id);
      if (!o) return { decision: 'HOLD', code: 'OBLIGATION_NOT_FOUND' };
      if (o.expiresAtMs != null && nowMs >= o.expiresAtMs)
        return { decision: 'HOLD', code: 'OBLIGATION_EXPIRED',
          reasonCode: 'OBLIGATION_EXPIRED' };
      const existing = await this.#record(q, id);
      const d = decideIntent(existing, canonOf(o), { channel, nowMs });
      if (d.record) await this.#saveRecord(q, d.record);
      const receipt = await this.#appendReceipt(q, { intentId: id,
        canonicalPayloadHash: o.payloadHash, decision: d.decision,
        reasonCode: d.reasonCode, channel,
        conflictFields: d.conflictFields ?? [],
        ledgerRef: d.ledgerRef ?? null, timestampMs: nowMs });
      o.attemptRefs.push({ channel, decision: d.decision,
        receiptHash: receipt.receiptHash, atMs: nowMs });
      if (d.decision === 'ALLOW') o.status = 'AUTHORIZED';
      await this.#saveObligation(q, o);
      return { decision: d.decision, reasonCode: d.reasonCode,
        intentId: id, canonicalPayloadHash: o.payloadHash,
        conflictFields: d.conflictFields ?? [],
        claimId: d.claimId ?? null, generation: d.generation ?? null,
        state: d.record?.state ?? existing?.state ?? null, receipt };
    });
  }
  async transition(id, event, opts = {}) {
    return withTransaction(this.client, async q => {
      await lock(q, `praesidium-intent:${id}`);
      await lock(q, 'praesidium-decision-chain');
      const o = await this.#obligation(q, id);
      if (!o) return { ok: false, code: 'OBLIGATION_NOT_FOUND',
        decision: 'HOLD', reasonCode: 'OBLIGATION_NOT_FOUND' };
      const nowMs = opts.nowMs ?? Date.now();
      const existing = await this.#record(q, id);
      const t = transitionIntent(existing, event, { ...opts, nowMs });
      if (t.ok && t.record) await this.#saveRecord(q, t.record);
      const receipt = await this.#appendReceipt(q, { intentId: id,
        canonicalPayloadHash: existing?.canonicalPayloadHash
          ?? o.payloadHash,
        decision: t.decision, reasonCode: t.reasonCode,
        channel: opts.channel ?? null,
        evidenceRefs: t.evidenceRefs ?? [],
        ledgerRef: t.ledgerRef ?? null, timestampMs: nowMs });
      if (t.ok && t.record) {
        o.status = STATUS_AFTER[t.record.state] ?? o.status;
        if (t.ledgerRef && !o.settlementRefs.some(
          r => r.hash === t.ledgerRef.hash
            && r.ledger === t.ledgerRef.ledger))
          o.settlementRefs.push(t.ledgerRef);
        await this.#saveObligation(q, o);
      }
      return { ok: t.ok, decision: t.decision, reasonCode: t.reasonCode,
        recoveryOutcome: t.recoveryOutcome ?? null,
        state: t.record?.state ?? existing?.state ?? null, receipt };
    });
  }
  async record(id) {
    return serializeOnClient(this.client, async () => {
      const q = (t, p) => this.client.query(t, p);
      const obligation = await this.#obligation(q, id);
      if (!obligation) return null;
      const { rows } = await q(
        'SELECT receipt FROM praesidium_decision_receipts ORDER BY seq ASC');
      const chain = rows.map(r => r.receipt);
      return { obligation, guardRecord: await this.#record(q, id),
        receipts: chain.filter(r => r.intentId === id),
        chainHead: chain[chain.length - 1]?.receiptHash ?? null,
        chainLength: chain.length };
    });
  }
  async receipts() {
    return serializeOnClient(this.client, async () => {
      const { rows } = await this.client.query(
        'SELECT receipt FROM praesidium_decision_receipts ORDER BY seq ASC');
      return rows.map(r => r.receipt);
    });
  }
}
