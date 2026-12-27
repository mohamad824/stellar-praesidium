// PostgreSQL Cross-Channel Intent store — shared-database scope.
// Atomicity arbiters, all in the database:
//  * PRIMARY KEY (intent_id): one business obligation, one record,
//    across every instance sharing this database.
//  * pg_advisory_xact_lock per intent + one chain lock (always taken
//    in that order): claim decision and decision-receipt append are
//    one transaction; concurrent channels serialize, exactly one
//    ALLOW wins, and the receipt chain cannot fork.
//  * UNIQUE (prev_receipt_hash) + PRIMARY KEY (seq) on receipts as
//    backstops if locking were ever bypassed.
// Honest scope: one PostgreSQL database (or an HA pair the operator
// runs). This is not proof of production HA; DB credentials are
// inside the trust boundary. Semantics are the shared pure reducer
// in src/cross-channel-intent.mjs — identical to memory/file stores.
import { canonicalPaymentIntent, decideIntent, transitionIntent,
  sealDecisionReceipt, verifyDecisionChain } from '../cross-channel-intent.mjs';
import { GENESIS_HASH } from '../chain.mjs';
import { withTransaction, serializeOnClient } from './postgres-store.mjs';
import { brandCapability } from '../capability.mjs';
import { attachPoolErrorHandler } from '../observability.mjs';

export const POSTGRES_INTENT_SCHEMA_SQL = `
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

export class PostgresIntentStore {
  constructor(client, { logger = null } = {}) {
    this.client = client;
    brandCapability(this, { persistent: true, shared: true,
      durable: true, async: true, scope: 'postgres-shared' });
    attachPoolErrorHandler(client, logger);
  }
  async init() {
    await withTransaction(this.client, async q => {
      await lock(q, 'praesidium_intents_schema');
      await q(POSTGRES_INTENT_SCHEMA_SQL);
    });
  }
  async #lastReceipt(q) {
    const { rows } = await q(
      'SELECT receipt FROM praesidium_decision_receipts ORDER BY seq DESC LIMIT 1');
    return rows[0]?.receipt ?? null;
  }
  async #appendReceipt(q, fields) {
    const prev = await this.#lastReceipt(q);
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
  async #get(q, intentId) {
    const { rows } = await q(
      'SELECT record FROM praesidium_intents WHERE intent_id = $1',
      [intentId]);
    return rows[0]?.record ?? null;
  }
  async #put(q, record) {
    await q(`INSERT INTO praesidium_intents (intent_id, state, record)
             VALUES ($1,$2,$3)
             ON CONFLICT (intent_id) DO UPDATE
               SET state = EXCLUDED.state, record = EXCLUDED.record`,
      [record.intentId, record.state, JSON.stringify(record)]);
  }

  /** Async twin of CrossChannelIntentGuard.evaluate. */
  async evaluate(input, { channel = null, nowMs = Date.now() } = {}) {
    const canon = canonicalPaymentIntent(input);
    return withTransaction(this.client, async q => {
      // Lock order is always intent-then-chain (malformed input has
      // no intent, so it takes only the chain lock).
      if (canon.ok) await lock(q, `praesidium-intent:${canon.intentId}`);
      await lock(q, 'praesidium-decision-chain');
      if (!canon.ok) {
        const receipt = await this.#appendReceipt(q, { intentId: null,
          canonicalPayloadHash: null, decision: 'HOLD',
          reasonCode: 'MALFORMED_INTENT', channel, timestampMs: nowMs });
        return { decision: 'HOLD', reasonCode: 'MALFORMED_INTENT',
          errors: canon.errors, receipt };
      }
      const existing = await this.#get(q, canon.intentId);
      const d = decideIntent(existing, canon, { channel, nowMs });
      if (d.record) await this.#put(q, d.record);
      const receipt = await this.#appendReceipt(q, {
        intentId: d.intentId,
        canonicalPayloadHash: d.canonicalPayloadHash,
        decision: d.decision, reasonCode: d.reasonCode, channel,
        conflictFields: d.conflictFields ?? [],
        ledgerRef: d.ledgerRef ?? null, timestampMs: nowMs });
      return { decision: d.decision, reasonCode: d.reasonCode,
        intentId: d.intentId,
        canonicalPayloadHash: d.canonicalPayloadHash,
        conflictFields: d.conflictFields ?? [],
        claimId: d.claimId ?? null, generation: d.generation ?? null,
        state: d.record?.state ?? existing?.state ?? null, receipt };
    });
  }

  async transition(intentId, event, opts = {}) {
    const nowMs = opts.nowMs ?? Date.now();
    return withTransaction(this.client, async q => {
      await lock(q, `praesidium-intent:${intentId}`);
      await lock(q, 'praesidium-decision-chain');
      const existing = await this.#get(q, intentId);
      const t = transitionIntent(existing, event, { ...opts, nowMs });
      if (t.ok && t.record) await this.#put(q, t.record);
      const receipt = await this.#appendReceipt(q, { intentId,
        canonicalPayloadHash: existing?.canonicalPayloadHash ?? null,
        decision: t.decision, reasonCode: t.reasonCode,
        channel: opts.channel ?? null,
        evidenceRefs: t.evidenceRefs ?? [],
        ledgerRef: t.ledgerRef ?? null, timestampMs: nowMs });
      return { ok: t.ok, decision: t.decision,
        reasonCode: t.reasonCode,
        recoveryOutcome: t.recoveryOutcome ?? null,
        state: t.record?.state ?? existing?.state ?? null, receipt };
    });
  }

  async get(intentId) {
    return serializeOnClient(this.client,
      () => this.#get((t, p) => this.client.query(t, p), intentId));
  }
  async receipts() {
    return serializeOnClient(this.client, async () => {
      const { rows } = await this.client.query(
        'SELECT receipt FROM praesidium_decision_receipts ORDER BY seq ASC');
      return rows.map(r => r.receipt);
    });
  }
  async verifyChain() {
    return verifyDecisionChain(await this.receipts());
  }
}
