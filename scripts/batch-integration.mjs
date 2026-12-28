#!/usr/bin/env node
// Batch integration across the three pillars, with honest labels:
//
//   PROTECT  batch safety gate over a payout batch that includes the
//            recorded real-testnet obligation, a duplicate entry and
//            a conflicting entry (SIMULATION of the batch itself).
//   PROTECT  cross-channel execution claim for that obligation in
//            shared PostgreSQL: api ALLOW, worker-retry DUPLICATE,
//            manual-retry DUPLICATE, changed amount CONFLICT
//            (REAL POSTGRESQL coordination; unique tenant per run).
//   RECOVER  UNKNOWN exception in the PostgreSQL exception queue,
//            decided by two authorized operators, then re-read by a
//            fresh instance (restart) with history chain verified.
//   VERIFY   reconciliation against the recorded REAL TESTNET ledger
//            evidence (docs/e2e-external-workflow-evidence.json,
//            operator-run 27 Dec 2026, ledger 6471202) — the ledger
//            row carries no internal obligationId, exactly like a
//            real Stellar transaction. Not re-fetched here; the
//            recorded hash/ledger are the evidence, labelled as such.
//   VERIFY   duplicate-excess reconciliation and CSV-tamper check
//            (SIMULATION), then a hash-sealed audit export carrying
//            every label above, verified including CSV regeneration.
//
// Nothing is signed or submitted; no new testnet transaction is
// created. Pilot 0, no independent validation, not production HA.
// Without PRAESIDIUM_PG_URL this exits 2 (NOT RUN) instead of
// substituting a simulation for the PostgreSQL claim.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateBatchSafety, buildEvidenceTimeline, reconcileBatch,
  PostgresExceptionQueue, exportAuditEvidence, verifyAuditEvidence }
  from '../src/batch-assurance.mjs';

const evidence = JSON.parse(readFileSync(new URL(
  '../docs/e2e-external-workflow-evidence.json', import.meta.url),
  'utf8'));
const recorded = evidence.obligation;
// Ledger row as a real Stellar transaction presents it: payment
// attributes + hash/ledger, NO internal obligationId.
export const recordedLedgerTx = () => ({
  sender: recorded.sender, destination: recorded.destination,
  asset: recorded.asset, amount: recorded.amount, memo: recorded.memo,
  memoType: 'text', hash: evidence.settledTxHash,
  ledger: evidence.ledger, successful: true });
export const INTEGRATION_LABELS = Object.freeze({
  batchGate: 'SIMULATION',
  postgresClaim: 'REAL POSTGRESQL (shared database, operator-run; not production HA)',
  exceptionQueue: 'REAL POSTGRESQL (durable, tenant-scoped, restart re-read)',
  ledgerEvidence: `REAL TESTNET RECORDED (operator-run ${evidence.at}, ledger ${evidence.ledger}, hash ${evidence.settledTxHash}; not re-fetched in this run)`,
  duplicateExcess: 'SIMULATION',
  pilot: 0, independentValidation: false,
  signedOrSubmittedByPraesidium: 0,
});

const check = (c, m) => { if (!c) throw new Error(m); };

export async function runBatchIntegration(url) {
  const tenantId = `batch-integration-${randomUUID().slice(0, 8)}`;
  // Unique tenant per run so the PostgreSQL claim/queue rows never
  // collide with a previous run; payment attributes are recorded.
  const entry = { ...recorded, tenantId };
  // PROTECT: batch gate — ready, duplicate blocked, conflict blocked.
  const batch = validateBatchSafety(
    [entry, entry, { ...entry, amount: '2' }],
    { tenantId, network: 'testnet' });
  check(batch.results.map(r => r.status).join()
    === 'READY,BLOCKED,BLOCKED',
    `batch gate: ${batch.results.map(r => r.status)}`);

  const pg = (await import('pg')).default;
  const { PostgresIntentStore } =
    await import('../src/stores/postgres-intent.mjs');
  const pool = new pg.Pool({ connectionString: url });
  const pool2 = new pg.Pool({ connectionString: url });
  try {
    // PROTECT: cross-channel claim, two instances, one database.
    const storeA = new PostgresIntentStore(pool);
    const storeB = new PostgresIntentStore(pool2);
    await storeA.init();
    const obligation = { ...entry, tenantId, network: 'testnet' };
    const decisions = [];
    decisions.push((await storeA.evaluate(obligation,
      { channel: 'api' })).decision);
    decisions.push((await storeB.evaluate(obligation,
      { channel: 'worker-retry' })).decision);
    decisions.push((await storeA.evaluate(obligation,
      { channel: 'manual-retry' })).decision);
    decisions.push((await storeB.evaluate(
      { ...obligation, amount: '2' },
      { channel: 'manual-retry' })).decision);
    check(decisions.join() === 'ALLOW,DUPLICATE,DUPLICATE,CONFLICT',
      `cross-channel decisions: ${decisions}`);

    // RECOVER: durable exception queue + restart re-read.
    const queueA = new PostgresExceptionQueue(pool, { tenantId,
      authorizedOperators: ['op-a', 'op-b'],
      requireSecondOperator: true });
    await queueA.init();
    const { exception } = await queueA.enqueue({
      obligationId: entry.obligationId, kind: 'UNKNOWN',
      reason: 'submission response withheld (recorded scenario)' });
    const decided = await queueA.decide({ exceptionId: exception.id,
      operatorId: 'op-a', decision: 'APPROVE_RECOVERY_INVESTIGATION',
      secondOperatorId: 'op-b' });
    check(decided.ok && decided.settlementFabricated === false,
      'exception decision must not fabricate settlement');
    const queueRestarted = new PostgresExceptionQueue(pool2,
      { tenantId, authorizedOperators: ['op-a', 'op-b'],
        requireSecondOperator: true });
    const openAfterRestart = await queueRestarted.open();
    check(openAfterRestart.length === 1
      && openAfterRestart[0].status === 'IN_REVIEW',
      'exception must survive restart in IN_REVIEW');
    const historyCheck = await queueRestarted.verifyHistory();
    check(historyCheck.ok && historyCheck.length === 1,
      'exception history chain must verify after restart');
    const exceptions = await queueRestarted.history();

    // VERIFY: recorded real-testnet ledger evidence, no obligationId
    // on the ledger row.
    const reconciliation = reconcileBatch([entry], [recordedLedgerTx()]);
    check(reconciliation.rows[0].status === 'MATCHED'
      && reconciliation.rows[0].ledger === evidence.ledger,
      `recorded ledger reconciliation: ${reconciliation.rows[0].status}`);
    // SIMULATION: one excess identical ledger payment = DUPLICATED,
    // still without any obligationId on the ledger rows.
    const dupSim = reconcileBatch([entry],
      [recordedLedgerTx(),
        { ...recordedLedgerTx(), hash: 'f'.repeat(64),
          ledger: evidence.ledger + 10 }]);
    check(dupSim.rows[0].status === 'DUPLICATED'
      && dupSim.rows[0].excessCount === 1
      && dupSim.unmatchedLedger.length === 0,
      'simulated excess must surface as DUPLICATED');

    const timeline = buildEvidenceTimeline({
      obligationId: entry.obligationId,
      attempts: [{ atMs: 1, channel: 'api' }],
      ledgerEvidence: [{ hash: evidence.settledTxHash,
        ledger: evidence.ledger, successful: true,
        provenance: 'recorded-real-testnet' }] });
    check(timeline.status === 'SUCCESS', 'timeline must resolve SUCCESS');

    const audit = exportAuditEvidence({ batch, reconciliation,
      exceptions, timelines: [timeline],
      labels: { ...INTEGRATION_LABELS,
        duplicateExcessSimulation: dupSim.rows[0].status } });
    check(verifyAuditEvidence(audit).ok, 'audit export must verify');
    const csvTampered = { ...audit,
      csv: audit.csv.replace('MATCHED', 'MISSING') };
    check(verifyAuditEvidence(csvTampered).code === 'CSV_MISMATCH',
      'CSV tamper must fail verification');
    return { tenantId, decisions, batch: batch.summary,
      reconciliation: reconciliation.summary,
      duplicateExcessSimulation: dupSim.rows[0].status,
      exceptionStatus: openAfterRestart[0].status,
      historyLength: historyCheck.length,
      auditHash: audit.auditHash, labels: INTEGRATION_LABELS };
  } finally {
    await pool.end().catch(() => {});
    await pool2.end().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.PRAESIDIUM_PG_URL || process.env.DATABASE_URL;
  if (!url) {
    console.log('BATCH INTEGRATION NOT RUN: PRAESIDIUM_PG_URL unset '
      + '(PostgreSQL claim/queue are not simulated as a substitute)');
    process.exit(2);
  }
  const r = await runBatchIntegration(url);
  console.log(JSON.stringify(r, null, 2));
  console.log('BATCH INTEGRATION PASS: batch gate -> PostgreSQL '
    + 'cross-channel claim -> durable exception queue -> recorded '
    + 'real-testnet ledger reconciliation -> sealed audit export');
}
