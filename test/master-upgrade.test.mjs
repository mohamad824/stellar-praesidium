import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PraesidiumClient, verifyEvidencePassport,
  runNecessityExperiment } from '../src/obligation.mjs';
import { FileObligationStore, PostgresObligationStore }
  from '../src/obligation-store.mjs';
import { canonicalJson } from '../src/chain.mjs';
import { sha256Hex } from '../src/sha256.mjs';

const PAYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV';
const base = { tenantId: 'marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', payer: PAYER,
  beneficiary: SELLER, asset: 'XLM', amount: '250' };
const HASH = 'c'.repeat(64);

test('file store: registry+claim survive restart, UNKNOWN held', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-obligation-'));
  try {
    const file = join(dir, 'store.json');
    const c1 = new PraesidiumClient({ store: new FileObligationStore(file) });
    const { obligation } = c1.createObligation(base);
    const auth = c1.authorizeAttempt(obligation.id, { channel: 'api' });
    assert.equal(auth.decision, 'ALLOW');
    c1.recordSubmission(obligation.id,
      { claimId: auth.claimId, txHash: HASH, uncertain: true });
    // Restart: new client, same file.
    const c2 = new PraesidiumClient({ store: new FileObligationStore(file) });
    const rec = c2.getAssuranceRecord(obligation.id);
    assert.equal(rec.obligation.status, 'UNKNOWN');
    assert.equal(rec.guardRecord.state, 'UNKNOWN');
    assert.equal(c2.authorizeAttempt(obligation.id,
      { channel: 'manual' }).decision, 'UNKNOWN');
    const v = c2.verifySettlement(obligation.id, { found: true,
      complete: true, operationMatches: true, hash: HASH,
      ledger: 6465424, successful: true });
    assert.equal(v.status, 'VERIFIED');
    const c3 = new PraesidiumClient({ store: new FileObligationStore(file) });
    assert.equal(c3.getAssuranceRecord(obligation.id)
      .obligation.status, 'CONFIRMED');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('file store: two instances, exactly one ALLOW', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-obligation-'));
  try {
    const file = join(dir, 'store.json');
    const a = new PraesidiumClient({ store: new FileObligationStore(file) });
    const b = new PraesidiumClient({ store: new FileObligationStore(file) });
    const { obligation } = a.createObligation(base);
    assert.equal(b.createObligation(base).idempotent, true);
    const decisions = [a, b, a, b].map((c, i) =>
      c.authorizeAttempt(obligation.id, { channel: `ch-${i}` }).decision);
    assert.equal(decisions.filter(d => d === 'ALLOW').length, 1);
    assert.equal(decisions.filter(d => d === 'DUPLICATE').length, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('postgres store outage fails closed, never ALLOW', async () => {
  const dead = { query: async () => { throw new Error('db down'); } };
  const client = new PraesidiumClient(
    { store: new PostgresObligationStore(dead) });
  const made = await client.createObligation(base);
  assert.equal(made.ok, false);
  assert.equal(made.code, 'STORE_UNAVAILABLE');
  const auth = await client.authorizeAttempt('whatever');
  assert.equal(auth.decision, 'HOLD');
  assert.equal(auth.code, 'STORE_UNAVAILABLE');
});

test('postgres obligation store: multi-instance one ALLOW (CI-gated)',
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
    try {
      const ref = `seller-pg-${Date.now()}`;
      const mk = () => PraesidiumClient.create(
        { store: new PostgresObligationStore(pool) });
      const [a, b] = await Promise.all([mk(), mk()]);
      const made = await a.createObligation(
        { ...base, businessReference: ref });
      assert.equal(made.ok, true);
      const id = made.obligation.id;
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) =>
        (i % 2 ? a : b).authorizeAttempt(id, { channel: `ch-${i}` })));
      assert.equal(rs.filter(r => r.decision === 'ALLOW').length, 1);
      const winner = rs.find(r => r.decision === 'ALLOW');
      await a.recordSubmission(id, { claimId: winner.claimId,
        txHash: HASH, uncertain: true });
      const c = await mk(); // restart-equivalent fresh client
      const rec = await c.getAssuranceRecord(id);
      assert.equal(rec.obligation.status, 'UNKNOWN');
      assert.equal((await c.authorizeAttempt(id,
        { channel: 'manual' })).decision, 'UNKNOWN');
    } finally { await pool.end(); }
  });

test('passport: forged VERIFIED and missing receipt rejected', () => {
  const c = new PraesidiumClient();
  const { obligation } = c.createObligation(base);
  c.authorizeAttempt(obligation.id, { channel: 'api' });
  const passport = c.exportPassport(obligation.id);
  assert.equal(verifyEvidencePassport(passport).integrity, 'VERIFIED');
  assert.equal(verifyEvidencePassport(passport).authenticity,
    'AUTHENTICITY_UNVERIFIED');
  // Forge settlement + recompute passport hash: still rejected,
  // because no receipt binds that ledger reference.
  const forged = structuredClone(passport);
  forged.obligation.status = 'CONFIRMED';
  forged.settlement = { status: 'VERIFIED',
    ledgerRef: { hash: HASH, ledger: 6465424 } };
  delete forged.passportHash;
  forged.passportHash = sha256Hex(
    `praesidium/evidence-passport/v1\n${canonicalJson(forged)}`);
  assert.equal(verifyEvidencePassport(forged).ok, false);
  // Remove a receipt + recompute hash: manifest catches it.
  const missing = structuredClone(passport);
  missing.receipts = [];
  delete missing.passportHash;
  missing.passportHash = sha256Hex(
    `praesidium/evidence-passport/v1\n${canonicalJson(missing)}`);
  assert.equal(verifyEvidencePassport(missing).ok, false);
});

test('necessity: strong baseline B acknowledged, D adds recovery', () => {
  const r = runNecessityExperiment();
  assert.equal(r.approaches.B_sharedDatabaseIdempotency
    .duplicateObligationsAccepted, 0);
  assert.equal(r.approaches.B_sharedDatabaseIdempotency
    .conflictDetected, true);
  assert.equal(r.approaches.D_praesidium.duplicateObligationsAccepted, 0);
  assert.equal(r.approaches.D_praesidium.unknownRecovery,
    'HELD_THEN_LEDGER_RESOLVED');
  assert.equal(r.approaches.D_praesidium.evidencePassport, true);
  assert.ok(r.approaches.A_requestIdempotency
    .duplicateObligationsAccepted > 0);
  assert.ok(r.approaches.C_queueDeduplication
    .duplicateObligationsAccepted > 0);
});
