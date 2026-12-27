#!/usr/bin/env node
// One benchmark entry point (consolidated 27 Dec 2026 from
// benchmark-lib/-cpu/-network/-postgres): per-request latency of the
// local decision paths (cpu), read-only Horizon testnet reads
// (network), and PostgreSQL reservation (postgres).
//
//   node scripts/benchmark.mjs cpu|network|postgres [--quick] [--write] [--json]
//
// Method contract: every request timed individually with
// performance.now(), warmup discarded, repeated runs, raw samples
// published; percentiles nearest-rank, population variance.
// Classifications stay per section (LOCAL INTEGRATION / REAL
// TESTNET read-only). The mapping-only baseline is a SIMULATION of
// SDP-shaped record mapping, NOT a measurement of SDP. Without a
// PostgreSQL URL the postgres section is SKIPPED_NO_POSTGRES with
// zero fabricated samples; unreachable network is UNVERIFIED_NETWORK.
import os from 'node:os';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as S from '@stellar/stellar-sdk';
import { validateAssurance } from '../src/assurance.mjs';
import { DuplicateGuard, MemoryGuardStore } from '../src/engines/guard.mjs';
import { sealReceipt, verifyReceipt } from '../src/evidence-receipt.mjs';
import { reconcileIndependent, mapSdpPayment, classifySdpOutcome } from '../src/ecosystem.mjs';

export const RESULTS_PATH = new URL('../docs/PERFORMANCE-RESULTS.json', import.meta.url);

export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

export function summarizeSamples(samplesMs) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { count: 0, p50Ms: null, p95Ms: null, p99Ms: null,
    meanMs: null, varianceMs2: null, stddevMs: null, minMs: null, maxMs: null };
  const mean = sorted.reduce((a, b) => a + b, 0) / n;
  const variance = sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const r = (x, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
  return { count: n, p50Ms: r(percentile(sorted, 50)), p95Ms: r(percentile(sorted, 95)),
    p99Ms: r(percentile(sorted, 99)), meanMs: r(mean), varianceMs2: r(variance, 6),
    stddevMs: r(Math.sqrt(variance)), minMs: r(sorted[0]), maxMs: r(sorted[n - 1]) };
}

export function benchEnvironment() {
  let commit = 'unknown';
  try { commit = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(); }
  catch { /* recorded as unknown, never guessed */ }
  const cpu = os.cpus()[0];
  return { commit, at: new Date().toISOString(), node: process.version,
    platform: `${os.platform()} ${os.arch()}`, osRelease: os.release(),
    cpuModel: cpu?.model ?? 'unknown', cpuCount: os.cpus().length,
    totalMemMiB: Math.round(os.totalmem() / 1048576),
    label: 'single-host operator-run measurement; shared VM noise possible; '
      + 'not production capacity, not end-to-end payment latency' };
}

// Time fn(i) per request across `runs` repeated runs. fn may be async.
// Errors are counted, never converted into samples.
export async function runRepeated({ runs = 3, perRun = 100, warmup = 10, fn }) {
  for (let i = 0; i < warmup; i++) { try { await fn(-1 - i); } catch { /* warmup */ } }
  const runResults = [];
  let errors = 0, attempted = 0;
  for (let run = 0; run < runs; run++) {
    const samples = [];
    for (let i = 0; i < perRun; i++) {
      attempted++;
      const t0 = performance.now();
      try { await fn(run * perRun + i); samples.push(performance.now() - t0); }
      catch { errors++; }
    }
    runResults.push({ run, rawSamplesMs: samples.map(x => Math.round(x * 10000) / 10000),
      summary: summarizeSamples(samples) });
  }
  const all = runResults.flatMap(r => r.rawSamplesMs);
  const runP50s = runResults.map(r => r.summary.p50Ms).filter(x => x != null);
  return { runs: runResults, combined: summarizeSamples(all),
    runToRunP50VarianceMs2: runP50s.length > 1
      ? summarizeSamples(runP50s).varianceMs2 : null,
    attempted, errors, errorRate: attempted ? errors / attempted : null };
}

// Merge one section into docs/PERFORMANCE-RESULTS.json, preserving the
// other sections. The file always states what the baseline is NOT.
export function writeResultsSection(section, data) {
  let doc = {};
  if (existsSync(RESULTS_PATH)) {
    try { doc = JSON.parse(readFileSync(RESULTS_PATH, 'utf8')); } catch { doc = {}; }
  }
  doc.kind = 'stellar-praesidium/performance-results';
  doc.validation = 'operator-run';
  doc.pilot = 0;
  doc.independentReviewer = 0;
  doc.baselineNote = 'The mapping-only baseline is a SIMULATION of local '
    + 'SDP-shaped record mapping (mapSdpPayment + classifySdpOutcome). '
    + 'It is NOT a measurement of the Stellar Disbursement Platform, '
    + 'claims no SDP weakness, and must never be quoted as SDP performance.';
  doc.methodology = 'docs/PERFORMANCE-METHODOLOGY.md';
  doc.sections = { ...(doc.sections ?? {}), [section]: data };
  doc.updatedAt = new Date().toISOString();
  writeFileSync(RESULTS_PATH, JSON.stringify(doc, null, 2) + '\n');
  return doc;
}

// CPU benchmark — per-request latency of the local decision paths.
//
//
// Classification: LOCAL INTEGRATION (real engines, one host, no
// network, no PostgreSQL, no signing). Each request is timed
// individually; raw samples + p50/p95/p99 + variance over repeated
// runs are published (docs/PERFORMANCE-METHODOLOGY.md). The
// mapping-only baseline is a SIMULATION of SDP-shaped record mapping,
// NOT a measurement of SDP itself.

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b & 0xff));
const SRC = enc(41), DST = enc(42), NOW = 1766534400000;

export async function runCpuBenchmark({ quick = false } = {}) {
  const runs = quick ? 2 : 3, perRun = quick ? 30 : 200;
  const acct = { exists: true, sequence: '100', balanceXlm: '1000', subentryCount: 0, balances: {} };
  const input = { sender: SRC, destination: DST, asset: 'XLM', amount: '25',
    memo: 'bench-cpu', networkPassphrase: S.Networks.TESTNET,
    expectedNetwork: 'testnet', feeStroops: 100, sequence: '101',
    timebounds: { minTime: 0, maxTime: NOW / 1000 + 300 }, idempotencyKey: 'bench-cpu-1' };
  const evidence = { fetchedAtMs: NOW, senderAccount: acct, destAccount: acct };
  const guard = new DuplicateGuard(new MemoryGuardStore());
  let seq = 0;
  const receiptInput = { paymentId: 'bench-cpu-1', sender: SRC, destination: DST,
    asset: 'XLM', amount: '25', memo: 'bench-cpu', idempotencyKey: 'bench-cpu-1',
    preflightVerdict: 'GO', finalGateResult: 'READY FOR HUMAN SIGNING',
    status: 'UNKNOWN', transactionHash: null, operationIndex: null, ledger: null,
    ledgerVerificationResult: 'not_proven', recoveryActions: [],
    reconciliationResult: 'unknown_not_submitted', issuedAtMs: NOW,
    evidenceFetchedAtMs: NOW, evidenceFreshnessMs: 600000 };
  const intents = Array.from({ length: 100 }, (_, i) => ({
    paymentIdentity: `pay-${i}`, destination: DST, asset: 'XLM', amount: '10' }));
  const ledger = Array.from({ length: 50 }, (_, i) => ({
    paymentIdentity: `pay-${i}`, status: 'SETTLED', successful: true,
    destination: DST, asset: 'XLM', amount: '10', txHash: 'ab'.repeat(32),
    ledger: 123456, operationIndex: 0 }));
  const sdpRecord = { id: 'pay-1', amount: '10.0000000',
    asset: { code: 'XLM', issuer: '' }, status: 'SUCCESS',
    stellar_transaction_id: 'ab'.repeat(32),
    receiver_wallet: { stellar_address: DST } };

  const workloads = [
    { name: 'validate_assurance', unit: 'one pre-signing verdict (VALIDATE)',
      fn: () => validateAssurance(input, evidence, { nowMs: NOW }).verdict },
    { name: 'duplicate_guard_reserve', unit: 'one exactly-once reservation (PROTECT, fresh key, accept path)',
      fn: () => guard.reserve({ sender: SRC, destination: DST, asset: 'XLM',
        amount: '25', memo: 'bench', idempotencyKey: `bench-cpu-${seq++}` }, 'bench').reserved },
    { name: 'receipt_seal_verify', unit: 'one receipt seal + verify (VERIFY)',
      fn: () => verifyReceipt(sealReceipt(receiptInput)).ok },
    { name: 'reconcile_100_intents', unit: 'one reconciliation of 100 intents vs 50 ledger rows (RECOVER/VERIFY)',
      fn: () => reconcileIndependent(intents, ledger).rows.length },
    { name: 'baseline_mapping_only_simulation',
      unit: 'one SDP-shaped record map + classify (SIMULATION baseline; NOT SDP, no SDP weakness claimed)',
      fn: () => classifySdpOutcome(mapSdpPayment(sdpRecord)).outcome },
  ];
  const results = [];
  for (const w of workloads) {
    const r = await runRepeated({ runs, perRun, warmup: 10, fn: w.fn });
    results.push({ name: w.name, unit: w.unit, ...r });
  }
  return { classification: 'LOCAL INTEGRATION', validation: 'operator-run',
    environment: benchEnvironment(),
    method: `per-request performance.now() timing, warmup 10 discarded, ${runs} repeated runs x ${perRun} requests, nearest-rank p50/p95/p99, population variance, raw samples published`,
    limits: 'local decision cost on the recorded environment only; not production capacity, not end-to-end payment latency, no Horizon/PostgreSQL/signing included',
    workloads: results };
}
// Network benchmark — per-request read-only Horizon testnet latency.
//
//
// Classification: REAL TESTNET (read-only GETs against Horizon
// testnet; nothing signed or submitted). Latency includes this
// host's internet path and Horizon's indexer — it is NOT Stellar
// ledger finality and NOT end-to-end payment latency. If the network
// is unreachable the status is UNVERIFIED_NETWORK with the error and
// zero fabricated samples (failures are counted, never timed as
// successes).

export const HORIZON_TESTNET = 'https://horizon-testnet.stellar.org';
// S1 happy-path hash from docs/TESTNET-EVIDENCE.json (real testnet tx,
// ledger 6418737) — read back, never re-submitted.
export const KNOWN_TX_HASH = '01352c1cbae2ec1ffbb11472a2f69eff4695032512323bc49c2e86d924fa3133';

export async function runNetworkBenchmark({ quick = false, fetchFn = fetch,
  baseUrl = HORIZON_TESTNET, timeoutMs = 8000 } = {}) {
  const get = async path => {
    const r = await fetchFn(`${baseUrl}${path}`,
      { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
    await r.text();
  };
  const runs = quick ? 2 : 3, perRun = quick ? 5 : 10;
  const workloads = [];
  for (const w of [
    { name: 'horizon_root', unit: 'one GET / (Horizon testnet root)', path: '/' },
    { name: 'horizon_tx_readback', unit: 'one GET /transactions/<known S1 hash> (ledger proof read-back)',
      path: `/transactions/${KNOWN_TX_HASH}` },
  ]) {
    const r = await runRepeated({ runs, perRun, warmup: 1, fn: () => get(w.path) });
    workloads.push({ name: w.name, unit: w.unit, ...r });
  }
  const anySamples = workloads.some(w => w.combined.count > 0);
  return { classification: 'REAL TESTNET', validation: 'operator-run',
    status: anySamples ? 'MEASURED' : 'UNVERIFIED_NETWORK',
    ...(anySamples ? {} : { reason: 'no successful Horizon response; zero samples fabricated, outcome stays UNVERIFIED' }),
    environment: benchEnvironment(), horizon: baseUrl,
    method: `per-request timing of read-only GETs, ${runs} repeated runs x ${perRun} requests, ${timeoutMs}ms timeout, raw samples published, failures counted as errors`,
    limits: 'internet path + Horizon indexer latency from this host; not Stellar finality, not submission latency, not production capacity',
    workloads };
}
// PostgreSQL benchmark — per-request reservation latency against a
// real PostgreSQL server (the exactly-once arbiter for multi-host).
//
//
// Classification: LOCAL INTEGRATION (one PostgreSQL server; in CI the
// postgres:17 service). Without AEGIS_PG_URL the result is an explicit
// SKIPPED_NO_POSTGRES with zero samples — never substituted numbers.
// Measures the accept path (fresh key per request) plus a duplicate
// probe: re-reserving the same sender+key must be blocked every time.

export async function runPostgresBenchmark({ quick = false, url = process.env.PRAESIDIUM_PG_URL || process.env.AEGIS_PG_URL } = {}) {
  const base = { classification: 'LOCAL INTEGRATION', validation: 'operator-run',
    environment: benchEnvironment(),
    method: 'per-request performance.now() timing of PostgresGuardStore.reserve (advisory lock + check + insert in one transaction), repeated runs, raw samples published',
    limits: 'one PostgreSQL server on the recorded environment; not a production cluster, not failover/partition latency, not end-to-end payment latency' };
  if (!url) return { ...base, status: 'SKIPPED_NO_POSTGRES',
    reason: 'PRAESIDIUM_PG_URL/AEGIS_PG_URL not set; no PostgreSQL server measured and no numbers substituted. CI runs this against postgres:17.',
    workloads: [] };
  const pg = (await import('pg')).default;
  const { PostgresGuardStore } = await import('../src/stores/postgres-store.mjs');
  const S = await import('@stellar/stellar-sdk');
  const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b & 0xff));
  const SRC = enc(61), DST = enc(62);
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  try {
    const store = new PostgresGuardStore(pool);
    await store.init();
    const tag = `bench-pg-${Date.now()}`;
    let seq = 0;
    const reserve = key => store.reserve({ sender: SRC, destination: DST,
      asset: 'XLM', amount: '1', memo: tag, idempotencyKey: key }, 'bench');
    const accept = await runRepeated({ runs: quick ? 2 : 3, perRun: quick ? 20 : 100,
      warmup: 5, fn: async () => { const r = await reserve(`${tag}-${seq++}`);
        if (!r.reserved) throw new Error('fresh-key reserve refused'); } });
    // Duplicate probe: same sender+key, every attempt must block.
    const dupKey = `${tag}-dup`;
    await reserve(dupKey);
    let dupBlocked = 0, dupAttempted = 0;
    const dup = await runRepeated({ runs: 2, perRun: quick ? 10 : 50, warmup: 0,
      fn: async () => { dupAttempted++; const r = await reserve(dupKey);
        if (!r.reserved && r.blocked) dupBlocked++; } });
    await pool.query('DELETE FROM settleback_reservations WHERE sender = $1 AND memo IS NULL AND record->>\'memo\' = $2', [SRC, tag])
      .catch(() => pool.query("DELETE FROM settleback_reservations WHERE record->>'memo' = $1", [tag]));
    return { ...base, status: 'MEASURED',
      workloads: [
        { name: 'postgres_reserve_accept', unit: 'one exactly-once reservation (fresh key)', ...accept },
        { name: 'postgres_reserve_duplicate_blocked', unit: 'one duplicate reservation attempt (must block)',
          duplicateBlocked: dupBlocked, duplicateAttempted: dupAttempted, ...dup },
      ] };
  } finally { await pool.end().catch(() => {}); }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [section, ...rest] = process.argv.slice(2);
  const runners = { cpu: runCpuBenchmark, network: runNetworkBenchmark, postgres: runPostgresBenchmark };
  if (!runners[section]) {
    console.error('usage: node scripts/benchmark.mjs cpu|network|postgres [--quick] [--write] [--json]');
    process.exit(2);
  }
  const data = await runners[section]({ quick: rest.includes('--quick') });
  if (rest.includes('--write')) writeResultsSection(section, data);
  if (rest.includes('--json')) console.log(JSON.stringify(data, null, 2));
  else {
    console.log(`${section} benchmark: ${data.status ?? 'MEASURED'} [${data.classification}]${data.reason ? ' — ' + data.reason : ''}`);
    for (const w of data.workloads ?? [])
      console.log(`${w.name}: p50=${w.combined.p50Ms}ms p95=${w.combined.p95Ms}ms p99=${w.combined.p99Ms}ms errors=${w.errors}/${w.attempted}`);
  }
}
