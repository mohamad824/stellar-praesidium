// Regression (27 Dec 2026, P1): verifySettlement() must return
// VERIFIED only after the settlement transition commits. A store
// failure during the transition (sync throw, async rejection, or a
// PostgreSQL disconnect mid-transaction) is fail-closed UNVERIFIED
// with status/receipts unchanged; a later retry may then succeed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PraesidiumClient } from '../src/obligation.mjs';
import { FileObligationStore, MemoryObligationStore,
  PostgresObligationStore } from '../src/obligation-store.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const base = { tenantId: 'marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', payer: PAYER,
  beneficiary: SELLER, asset: 'XLM', amount: '250' };
const HASH = 'c'.repeat(64);
const EVIDENCE = { found: true, complete: true,
  operationMatches: true, hash: HASH, ledger: 6465424,
  successful: true };
const run = promisify(execFile);

// Store wrapper whose RECOVER transition fails while armed.
class FlakyStore {
  constructor(inner, { asyncStore = false } = {}) {
    this.inner = inner; this.armed = false; this.asyncStore = asyncStore;
  }
  #wrap(fn) {
    return this.asyncStore ? Promise.resolve().then(fn) : fn();
  }
  create(o) { return this.#wrap(() => this.inner.create(o)); }
  get(id) { return this.#wrap(() => this.inner.get(id)); }
  updateStatus(id, s) {
    return this.#wrap(() => this.inner.updateStatus(id, s)); }
  authorize(id, opts) {
    return this.#wrap(() => this.inner.authorize(id, opts)); }
  transition(id, event, opts) {
    if (this.armed && event === 'RECOVER') {
      const e = new Error('connection terminated during transition');
      if (this.asyncStore) return Promise.reject(e);
      throw e;
    }
    return this.#wrap(() => this.inner.transition(id, event, opts));
  }
  record(id) { return this.#wrap(() => this.inner.record(id)); }
  receipts() { return this.#wrap(() => this.inner.receipts()); }
}

async function unknownObligation(client, input = base) {
  const made = await client.createObligation(input);
  assert.equal(made.ok, true);
  const auth = await client.authorizeAttempt(made.obligation.id,
    { channel: 'api' });
  assert.equal(auth.decision, 'ALLOW');
  await client.recordSubmission(made.obligation.id,
    { claimId: auth.claimId, txHash: HASH, uncertain: true });
  const rec = await client.getAssuranceRecord(made.obligation.id);
  assert.equal(rec.obligation.status, 'UNKNOWN');
  return made.obligation.id;
}

test('verifySettlement: sync store failure is UNVERIFIED, retry ok',
  async () => {
    const store = new FlakyStore(new MemoryObligationStore());
    const c = new PraesidiumClient({ store });
    const id = await unknownObligation(c);
    const before = c.getAssuranceRecord(id);
    store.armed = true;
    const v = c.verifySettlement(id, EVIDENCE);
    assert.equal(v.status, 'UNVERIFIED');
    assert.equal(v.code, 'STORE_UNAVAILABLE');
    const after = c.getAssuranceRecord(id);
    assert.equal(after.obligation.status, 'UNKNOWN');
    assert.equal(after.guardRecord.state, 'UNKNOWN');
    assert.equal(after.receipts.length, before.receipts.length);
    store.armed = false;
    assert.equal(c.verifySettlement(id, EVIDENCE).status, 'VERIFIED');
    assert.equal(c.getAssuranceRecord(id).obligation.status,
      'CONFIRMED');
  });

test('verifySettlement: async store rejection is UNVERIFIED, retry ok',
  async () => {
    const store = new FlakyStore(new MemoryObligationStore(),
      { asyncStore: true });
    const c = new PraesidiumClient({ store });
    const id = await unknownObligation(c);
    const before = await c.getAssuranceRecord(id);
    store.armed = true;
    const v = await c.verifySettlement(id, EVIDENCE);
    assert.equal(v.status, 'UNVERIFIED');
    assert.equal(v.code, 'STORE_UNAVAILABLE');
    const after = await c.getAssuranceRecord(id);
    assert.equal(after.obligation.status, 'UNKNOWN');
    assert.equal(after.guardRecord.state, 'UNKNOWN');
    assert.equal(after.receipts.length, before.receipts.length);
    store.armed = false;
    assert.equal((await c.verifySettlement(id, EVIDENCE)).status,
      'VERIFIED');
    assert.equal((await c.getAssuranceRecord(id)).obligation.status,
      'CONFIRMED');
  });

test('verifySettlement: refused transition never VERIFIED; settled '
  + 're-verify is idempotent only for the same ledger reference',
  async () => {
    const c = new PraesidiumClient();
    const { obligation } = c.createObligation(base);
    c.authorizeAttempt(obligation.id, { channel: 'api' });
    // CLAIMED (never submitted): RECOVER transition is refused, so
    // success-shaped evidence alone must not produce VERIFIED.
    const refused = c.verifySettlement(obligation.id, EVIDENCE);
    assert.equal(refused.status, 'UNVERIFIED');
    assert.equal(c.getAssuranceRecord(obligation.id)
      .obligation.status, 'AUTHORIZED');
    const auth = c.getAssuranceRecord(obligation.id);
    assert.equal(auth.guardRecord.state, 'CLAIMED');
    // Drive to UNKNOWN, settle, then re-verify.
    const c2 = new PraesidiumClient();
    const id = await unknownObligation(c2);
    assert.equal(c2.verifySettlement(id, EVIDENCE).status, 'VERIFIED');
    const settled = c2.getAssuranceRecord(id);
    const again = c2.verifySettlement(id, EVIDENCE);
    assert.equal(again.status, 'VERIFIED');
    assert.equal(c2.getAssuranceRecord(id).receipts.length,
      settled.receipts.length);
    const other = c2.verifySettlement(id,
      { ...EVIDENCE, hash: 'd'.repeat(64), ledger: 6465425 });
    assert.equal(other.status, 'UNVERIFIED');
  });

test('file store: two processes race verifySettlement, one '
  + 'settlement receipt, CONFIRMED after restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-verify-'));
  try {
    const file = join(dir, 'store.json');
    const c = new PraesidiumClient(
      { store: new FileObligationStore(file) });
    const id = await unknownObligation(c);
    const src = new URL('../src/', import.meta.url).href;
    const child = `
      import { PraesidiumClient } from '${src}obligation.mjs';
      import { FileObligationStore } from '${src}obligation-store.mjs';
      const [file, id, evidence] = process.argv.slice(1);
      const c = new PraesidiumClient(
        { store: new FileObligationStore(file) });
      const v = c.verifySettlement(id, JSON.parse(evidence));
      console.log(JSON.stringify({ status: v.status,
        code: v.code ?? null }));`;
    const args = ['--input-type=module', '-e', child, file, id,
      JSON.stringify(EVIDENCE)];
    const outs = await Promise.all([run(process.execPath, args),
      run(process.execPath, args)]);
    const statuses = outs.map(o => JSON.parse(o.stdout.trim()).status);
    assert.ok(statuses.includes('VERIFIED'), statuses.join(','));
    assert.ok(statuses.every(s => ['VERIFIED', 'UNVERIFIED']
      .includes(s)), statuses.join(','));
    // Restart: fresh client on the same file.
    const c2 = new PraesidiumClient(
      { store: new FileObligationStore(file) });
    const rec = c2.getAssuranceRecord(id);
    assert.equal(rec.obligation.status, 'CONFIRMED');
    assert.equal(rec.guardRecord.state, 'SETTLED');
    const settlements = rec.receipts.filter(r =>
      r.reasonCode === 'LEDGER_SETTLEMENT_BOUND_TO_INTENT');
    assert.equal(settlements.length, 1);
    assert.equal(settlements[0].ledgerRef.hash, HASH);
    assert.equal(settlements[0].ledgerRef.ledger, EVIDENCE.ledger);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('postgres store: disconnect mid-transition rolls back status '
  + 'and receipt; restart UNKNOWN, retry CONFIRMED (CI-gated)',
  async (t) => {
    const url = process.env.PRAESIDIUM_PG_URL;
    if (!url) {
      if (process.env.PRAESIDIUM_PG_REQUIRE === '1')
        throw new Error('PRAESIDIUM_PG_REQUIRE=1 but PRAESIDIUM_PG_URL unset');
      t.skip('PRAESIDIUM_PG_URL unset (CI runs it against postgres:17)');
      return;
    }
    const pg = (await import('pg')).default;
    const pool = new pg.Pool({ connectionString: url });
    // Pool wrapper: while armed, the receipt INSERT inside the
    // settlement transaction fails as if the connection dropped,
    // after the intent record was already updated in-transaction.
    let armed = false;
    const flakyPool = {
      _clients: [], totalCount: 1,
      on: (...a) => pool.on(...a),
      listenerCount: (...a) => pool.listenerCount(...a),
      query: (...a) => pool.query(...a),
      connect: async () => {
        const conn = await pool.connect();
        return {
          query: async (text, params) => {
            if (armed && /INSERT INTO praesidium_decision_receipts/
              .test(text))
              throw new Error('connection terminated mid-transition');
            return conn.query(text, params);
          },
          release: (...a) => conn.release(...a),
        };
      },
    };
    try {
      const ref = `seller-verify-${Date.now()}`;
      const mk = store => PraesidiumClient.create({ store });
      const a = await mk(new PostgresObligationStore(flakyPool));
      const id = await unknownObligation(a,
        { ...base, businessReference: ref });
      // Restart-equivalent fresh client: UNKNOWN survives.
      const b = await mk(new PostgresObligationStore(pool));
      const before = await b.getAssuranceRecord(id);
      assert.equal(before.obligation.status, 'UNKNOWN');
      assert.equal(before.guardRecord.state, 'UNKNOWN');
      armed = true;
      const v = await a.verifySettlement(id, EVIDENCE);
      assert.equal(v.status, 'UNVERIFIED');
      assert.equal(v.code, 'STORE_UNAVAILABLE');
      armed = false;
      // Rollback: status, guard state and receipts unchanged.
      const after = await b.getAssuranceRecord(id);
      assert.equal(after.obligation.status, 'UNKNOWN');
      assert.equal(after.guardRecord.state, 'UNKNOWN');
      assert.equal(after.receipts.length, before.receipts.length);
      // chainLength is global across obligations sharing the
      // database, so only this obligation's receipts are asserted.
      // Retry with the database back: commits, then CONFIRMED.
      assert.equal((await a.verifySettlement(id, EVIDENCE)).status,
        'VERIFIED');
      const c = await mk(new PostgresObligationStore(pool));
      const done = await c.getAssuranceRecord(id);
      assert.equal(done.obligation.status, 'CONFIRMED');
      assert.equal(done.guardRecord.state, 'SETTLED');
      assert.equal(done.receipts.length, before.receipts.length + 1);
    } finally { await pool.end(); }
  });
