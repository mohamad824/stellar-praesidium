#!/usr/bin/env node
// Two Independent Instances, One Shared Database — PostgreSQL
// cross-instance demonstration of Cross-Channel Payment Intent
// Protection.
//
//   npm run demo:postgres:channels
//
// Every "instance" below is a SEPARATE Node.js process with its own
// pg Pool, coordinating only through one shared PostgreSQL database
// (src/stores/postgres-intent.mjs). No in-memory lock is involved;
// if PostgreSQL is not configured this script exits 2 (NOT RUN)
// with the exact prerequisite instead of substituting a simulation.
//
// Prerequisite (one of):
//   docker compose up -d --wait postgres   (digest-pinned postgres:17)
//   PRAESIDIUM_PG_URL=postgres://postgres:praesidium@localhost:5432/praesidium \
//     npm run demo:postgres:channels
// Any reachable PostgreSQL works via PRAESIDIUM_PG_URL /
// PRAESIDIUM_PG_URL / DATABASE_URL. Use a disposable database: the
// demo writes intent + decision-receipt rows (unique tenant per run).
//
// Scenarios: 2 instances concurrent, instance restart, 4 instances
// concurrent, 16 concurrent requests, cross-instance CONFLICT,
// UNKNOWN held across instances, crash before commit (rollback, no
// partial claim), crash after commit (claim survives), unreachable
// database (error, never a false ALLOW). Exactly one ALLOW per
// obligation generation; receipt chain verified at the end.
//
// HONEST LABELS: REAL POSTGRESQL coordination (local or CI). The
// payout itself is a fixture obligation — nothing is signed or
// submitted to Stellar, and this is not testnet evidence and not
// proof of production HA (one database, operator-run).
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as S from '@stellar/stellar-sdk';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const self = fileURLToPath(import.meta.url);
const pgUrl = () => process.env.PRAESIDIUM_PG_URL
  || process.env.PRAESIDIUM_PG_URL || process.env.DATABASE_URL || null;

// --- worker mode: one independent instance process ------------------
async function worker(spec) {
  const pg = (await import('pg')).default;
  const { PostgresIntentStore } =
    await import('../src/stores/postgres-intent.mjs');
  const pool = new pg.Pool({ connectionString: spec.url });
  const store = new PostgresIntentStore(pool);
  const wait = spec.startAt - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  try {
    if (spec.action === 'crash-before-commit') {
      // Open a transaction, write a partial claim, die before COMMIT.
      // PostgreSQL must roll it back: no silent partial claim.
      const client = await pool.connect();
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO praesidium_intents (intent_id, state, record)
         VALUES ($1,'CLAIMED','{}')`, [spec.fakeIntentId]);
      process.kill(process.pid, 'SIGKILL');
    }
    if (spec.action === 'evaluate-then-crash') {
      const r = await store.evaluate(spec.obligation,
        { channel: spec.channel });
      // Commit already happened inside evaluate; die before reporting.
      console.log(JSON.stringify({ pid: process.pid,
        decision: r.decision, claimId: r.claimId, intentId: r.intentId }));
      process.kill(process.pid, 'SIGKILL');
    }
    if (spec.action === 'transition-unknown') {
      const r = await store.transition(spec.intentId, 'UNKNOWN',
        { claimId: spec.claimId, channel: spec.channel });
      console.log(JSON.stringify({ pid: process.pid, ok: r.ok,
        decision: r.decision, state: r.state }));
    } else {
      const r = await store.evaluate(spec.obligation,
        { channel: spec.channel });
      console.log(JSON.stringify({ pid: process.pid,
        decision: r.decision, reasonCode: r.reasonCode,
        claimId: r.claimId, intentId: r.intentId,
        conflictFields: r.conflictFields }));
    }
  } catch (e) {
    console.log(JSON.stringify({ pid: process.pid, decision: 'ERROR',
      error: String(e.code || e.message).slice(0, 120) }));
  } finally {
    await pool.end().catch(() => {});
  }
}

function runWorker(spec) {
  return new Promise(resolve => {
    const child = spawn(process.execPath,
      [self, '--worker', JSON.stringify(spec)],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.on('close', code => {
      const line = out.trim().split('\n').filter(Boolean).pop();
      let parsed = null;
      try { parsed = JSON.parse(line); } catch {}
      resolve({ code, result: parsed, stderr: err.slice(0, 200) });
    });
  });
}

const check = (c, m) => { if (!c) throw new Error(m); };

export async function runPostgresCrossInstanceDemo(url) {
  const started = Date.now();
  const tenantId = `demo-${randomUUID().slice(0, 8)}`;
  const obligation = id => ({
    tenantId, obligationId: id, sender: enc(41), destination: enc(42),
    asset: `USDC:${enc(43)}`, amount: '250', network: 'testnet',
    memo: 'seller-1048-june' });
  const pg = (await import('pg')).default;
  const { PostgresIntentStore } =
    await import('../src/stores/postgres-intent.mjs');
  const pool = new pg.Pool({ connectionString: url });
  const store = new PostgresIntentStore(pool);
  const steps = [];
  const counts = { ALLOW: 0, DUPLICATE: 0, CONFLICT: 0, UNKNOWN: 0,
    ERROR: 0 };
  const tally = rs => rs.forEach(r => {
    if (counts[r.result?.decision] != null) counts[r.result.decision]++;
  });
  try {
    await store.init();
    const concurrent = async (n, obl, label) => {
      const startAt = Date.now() + 1200;
      const rs = await Promise.all(Array.from({ length: n }, (_, i) =>
        runWorker({ url, obligation: obl, channel: `instance-${i}`,
          startAt })));
      tally(rs);
      const decisions = rs.map(r => r.result?.decision);
      check(decisions.filter(d => d === 'ALLOW').length === 1,
        `${label}: exactly one ALLOW, got ${decisions}`);
      check(decisions.filter(d => d === 'DUPLICATE').length === n - 1,
        `${label}: rest DUPLICATE, got ${decisions}`);
      check(new Set(rs.map(r => r.result?.pid)).size === n,
        `${label}: ${n} independent processes`);
      steps.push({ scenario: label, requests: n, decisions,
        result: 'EXACTLY_ONE_ALLOW' });
      return rs.find(r => r.result?.decision === 'ALLOW').result;
    };

    // 1) Two independent instances, one obligation, concurrently.
    const winner = await concurrent(2, obligation('seller-1048-june'),
      'two independent instances, same obligation');
    // 2) Restart: a brand-new instance process re-presents it.
    const restart = await runWorker({ url,
      obligation: obligation('seller-1048-june'),
      channel: 'restarted-instance', startAt: Date.now() });
    tally([restart]);
    check(restart.result?.decision === 'DUPLICATE',
      `restart must not ALLOW again, got ${restart.result?.decision}`);
    steps.push({ scenario: 'instance restart, same obligation',
      decisions: [restart.result.decision], result: 'NO_SECOND_ALLOW' });
    // 3) Four instances concurrently (new obligation).
    await concurrent(4, obligation('seller-1049-june'),
      'four independent instances, same obligation');
    // 4) Sixteen concurrent requests (new obligation).
    await concurrent(16, obligation('seller-1050-june'),
      'sixteen concurrent requests, same obligation');
    // 5) Cross-instance CONFLICT: changed amount, same obligation.
    const conflict = await runWorker({ url,
      obligation: { ...obligation('seller-1048-june'), amount: '500' },
      channel: 'instance-conflict', startAt: Date.now() });
    tally([conflict]);
    check(conflict.result?.decision === 'CONFLICT',
      `changed amount must CONFLICT, got ${conflict.result?.decision}`);
    steps.push({ scenario: 'changed amount from another instance',
      decisions: ['CONFLICT'], result: 'CONFLICT_DETECTED' });
    // 6) UNKNOWN held across instances: winner times out, retry from
    //    a new instance is UNKNOWN, never a blind second ALLOW.
    const unk = await runWorker({ url, action: 'transition-unknown',
      intentId: winner.intentId, claimId: winner.claimId,
      channel: 'instance-0', startAt: Date.now() });
    check(unk.result?.state === 'UNKNOWN', 'winner marks UNKNOWN');
    const retry = await runWorker({ url,
      obligation: obligation('seller-1048-june'),
      channel: 'recovery-instance', startAt: Date.now() });
    tally([retry]);
    check(retry.result?.decision === 'UNKNOWN',
      `retry during UNKNOWN must hold, got ${retry.result?.decision}`);
    steps.push({ scenario: 'timeout UNKNOWN, retry from new instance',
      decisions: ['UNKNOWN'], result: 'UNKNOWN_HELD' });
    // 7) Crash before commit: partial claim rolls back, obligation
    //    remains claimable exactly once afterwards.
    const fakeIntentId = `crash-${randomUUID()}`;
    await runWorker({ url, action: 'crash-before-commit', fakeIntentId,
      startAt: Date.now() });
    const { rows } = await pool.query(
      'SELECT count(*)::int AS n FROM praesidium_intents WHERE intent_id=$1',
      [fakeIntentId]);
    check(rows[0].n === 0, 'crashed transaction left a partial claim');
    steps.push({ scenario: 'process crash before commit',
      decisions: [], result: 'ROLLED_BACK_NO_PARTIAL_CLAIM' });
    // 8) Crash after commit: the claim survives; next instance sees
    //    DUPLICATE, not a fresh ALLOW.
    const crashed = await runWorker({ url, action: 'evaluate-then-crash',
      obligation: obligation('seller-1051-june'),
      channel: 'crashing-instance', startAt: Date.now() });
    tally([crashed]);
    check(crashed.result?.decision === 'ALLOW',
      'crash-after-commit worker claimed first');
    const after = await runWorker({ url,
      obligation: obligation('seller-1051-june'),
      channel: 'surviving-instance', startAt: Date.now() });
    tally([after]);
    check(after.result?.decision === 'DUPLICATE',
      `claim must survive crash, got ${after.result?.decision}`);
    steps.push({ scenario: 'process crash after commit',
      decisions: ['ALLOW', 'DUPLICATE'], result: 'CLAIM_SURVIVED' });
    // 9) Unreachable database: error surfaces, never a false ALLOW.
    const dead = await runWorker({
      url: 'postgres://postgres:praesidium@127.0.0.1:1/aegis',
      obligation: obligation('seller-1052-june'),
      channel: 'partitioned-instance', startAt: Date.now() });
    tally([dead]);
    check(dead.result?.decision === 'ERROR',
      `unreachable DB must error, got ${dead.result?.decision}`);
    steps.push({ scenario: 'database unreachable',
      decisions: ['ERROR'], result: 'NO_FALSE_ALLOW' });

    const chain = await store.verifyChain();
    check(chain.ok, `decision receipt chain invalid: ${chain.detail}`);
    return { label: 'REAL POSTGRESQL cross-instance (operator-run, '
        + 'fixture obligation; nothing signed or submitted)',
      scope: 'postgres-shared (one database; not production HA)',
      tenantId, steps, counts,
      receiptChain: { ok: chain.ok, length: chain.length,
        head: chain.head },
      durationMs: Date.now() - started };
  } finally {
    await pool.end().catch(() => {});
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === '--worker') {
    await worker(JSON.parse(process.argv[3]));
  } else {
    const url = pgUrl();
    if (!url) {
      console.log('NOT RUN: PostgreSQL is not configured, so the '
        + 'cross-instance demonstration was NOT executed. This is '
        + 'not a pass and no in-memory simulation was substituted.');
      console.log('Prerequisite: docker compose up -d --wait postgres');
      console.log('Then: PRAESIDIUM_PG_URL=postgres://postgres:praesidium@'
        + 'localhost:5432/praesidium npm run demo:postgres:channels');
      process.exit(2);
    }
    try {
      const r = await runPostgresCrossInstanceDemo(url);
      if (process.argv.includes('--json')) {
        console.log(JSON.stringify(r, null, 2));
      } else {
        console.log('Two Independent Instances, One Shared Database');
        console.log(r.label);
        for (const s of r.steps)
          console.log(`  ${s.scenario}: ${s.result}`
            + (s.decisions.length ? ` [${s.decisions.join(', ')}]` : ''));
        console.log(`  totals ALLOW=${r.counts.ALLOW} `
          + `DUPLICATE=${r.counts.DUPLICATE} CONFLICT=${r.counts.CONFLICT} `
          + `UNKNOWN=${r.counts.UNKNOWN} ERROR=${r.counts.ERROR}`);
        console.log(`  receipt chain verified: ${r.receiptChain.length} `
          + `receipts, head ${r.receiptChain.head.slice(0, 16)}…`);
        console.log(`  scope: ${r.scope}; duration ${r.durationMs}ms`);
      }
      console.log('POSTGRES CROSS-INSTANCE DEMO PASS');
    } catch (e) {
      console.error('POSTGRES CROSS-INSTANCE DEMO FAIL:', e.message);
      process.exit(1);
    }
  }
}
