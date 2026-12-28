#!/usr/bin/env node
// Stellar Praesidium — ONE judge path, four stages, one run:
//
//   npm ci               (once, after clone; JS dependencies only)
//   npm run demo:60   (this script; --json for machine-readable)
//
// Narrative (Zul order, 28 Dec 2026): PROBLEM -> PREVENTION ->
// RECOVERY -> EVIDENCE, inside the three pillars only.
//   PROBLEM    one payout obligation can arrive through many
//              channels and its outcome can be lost; paying twice
//              or resending blind is the operator's loss.
//   [1/4] PROTECT  payment succeeds: validate GO -> reserve ->
//              final gate -> settlement proven from ledger evidence
//   [2/4] PROTECT  duplicate rejected: cross-channel intent
//              protection, the core engine — API ALLOW, worker
//              retry and manual resend DUPLICATE, changed amount
//              CONFLICT, receipt chain verified
//   [3/4] RECOVER  UNKNOWN investigated: lost response held
//              UNKNOWN, reissue refused, resolved only by ledger
//              proof
//   [4/4] RECOVER+VERIFY  failure repaired: missing trustline
//              WILL FAIL -> unsigned repair plan -> staged repair
//              verification -> reissue proposed -> settlement
//              verified (the EVIDENCE close: every stage leaves a
//              receipt/ledger proof a judge can re-check)
//
// Offline and deterministic: Node >= 22.13 only — no network, no
// PostgreSQL, no Rust/cargo, no keys. Every stage runs the REAL
// production engines in src/ (assurance, Duplicate Guard, planner /
// signing gate, ledger settlement, recovery machine, recovery plan,
// staged RecoveryCase) and stage 2 runs the core cross-channel
// engine itself (PraesidiumClient.evaluateAttempt on the obligation
// store — the same code the dashboard runs in the browser). Nothing is signed, submitted, or settled on
// any network by this script, and Praesidium never signs/submits.
//
// HONEST LABELS: account and Horizon evidence here is deterministic
// LOCAL SIMULATION (fixture data injected through the same fetchFn
// seam the production Horizon client uses; fixture hashes are not
// real transactions — do not look them up). The real testnet
// counterparts are committed evidence, referenced at the end and NOT
// contacted or re-verified by this run: docs/TESTNET-EVIDENCE-10.json
// (S1 success, S4/S10 duplicate, S6/S7 UNKNOWN, S3 trustline repair),
// anchored on Soroban testnet (docs/TESTNET-DEPLOYMENT.md); verify
// those read-only with scripts/verify-testnet-anchor.sh or
// `node scripts/judge-60.mjs -- --live-anchor`.
//
// Exit code: 0 only when all four stages PASS; 1 otherwise.
import { readFileSync } from 'node:fs';
import * as S from '@stellar/stellar-sdk';
import { validateAssurance } from '../src/assurance.mjs';
import { DuplicateGuard, MemoryGuardStore, reservePlan }
  from '../src/engines/guard.mjs';
import { buildUnsigned, recoveryPlan, verifyBeforeSigning }
  from '../src/engines/planner.mjs';
import { bindPlanXdr } from '../src/signing-gate.mjs';
import { fetchHorizonSettlement, settleReservationFromLedger }
  from '../src/ledger-settlement.mjs';
import { RecoveryMachine } from '../src/recovery-machine.mjs';
import { RecoveryCase } from '../src/engines/recovery-verification.mjs';
import { PraesidiumClient, verifyDecisionChain } from '../src/index.mjs';

const pkg = JSON.parse(readFileSync(
  new URL('../package.json', import.meta.url), 'utf8'));

export const JUDGE_PATH_META = Object.freeze({
  name: 'Stellar Praesidium',
  tagline: 'Secure Every Payment. Recover Every Failure.',
  version: pkg.version,
  repo: 'https://github.com/mohamad824/stellar-praesidium',
  demo: 'https://mohamad824.github.io/stellar-praesidium/',
  evidenceLabel: 'LOCAL SIMULATION (deterministic fixtures, offline; '
    + 'nothing signed/submitted/settled on any network)',
  testnetReference: 'docs/TESTNET-EVIDENCE-10.json (real testnet, '
    + 'hash-chained, Soroban-anchored; referenced, not contacted '
    + 'by this run — see docs/TESTNET-DEPLOYMENT.md)',
});

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const F = Object.freeze({
  source: enc(31), destination: enc(32), issuer: enc(33),
  networkPassphrase: S.Networks.TESTNET,
  nowMs: Date.UTC(2026, 11, 25, 3, 0, 0), // fixed clock: deterministic
});
// Fixture hashes: deterministic placeholders for simulated ledger
// evidence. They are NOT real transaction hashes.
const HASH_OK = 'a1'.repeat(32);
const HASH_UNKNOWN = 'b2'.repeat(32);
const HASH_REPAIR = 'c3'.repeat(32);

const check = (cond, msg) => { if (!cond) throw new Error(msg); };
const short = h => `${String(h).slice(0, 12)}…`;

// Simulated Horizon (fixture fetchFn): serves exactly the tx +
// operations shapes the production fetchLedgerEvidence parses, so
// the real settlement validation runs unchanged. No network.
function horizonFixture({ hash, memo, amount, ledger, asset = null }) {
  return async url => ({ ok: true, status: 200,
    json: async () => url.includes('/operations')
      ? { _embedded: { records: [{ type: 'payment', to: F.destination,
            from: F.source, source_account: F.source,
            ...(asset
              ? { asset_type: 'credit_alphanum4', asset_code: asset.code,
                  asset_issuer: asset.issuer }
              : { asset_type: 'native' }),
            amount }] }, _links: {} }
      : { hash, successful: true, ledger, operation_count: 1,
          source_account: F.source, memo, memo_type: 'text',
          // Reservations are stamped at real run time, so the
          // fixture tx must close after them: created_at is
          // dynamic (fetch time), never the fixed scenario clock
          // — a fixed past created_at is
          // evidence_predates_reservation. Settle/fetch calls
          // below likewise use Date.now(); F.nowMs stays the
          // deterministic clock for validation/recovery logic.
          created_at: new Date(Date.now()).toISOString() } });
}

function assuranceInput(payout, sequence) {
  return { sender: payout.sender, destination: payout.destination,
    asset: payout.asset, amount: payout.amount, memo: payout.memo,
    networkPassphrase: F.networkPassphrase, expectedNetwork: 'testnet',
    feeStroops: 100, sequence,
    timebounds: { minTime: 0, maxTime: F.nowMs / 1000 + 300 },
    idempotencyKey: payout.idempotencyKey };
}
const acctEvidence = (over = {}) => ({ fetchedAtMs: F.nowMs,
  senderAccount: { exists: true, sequence: '100', balanceXlm: '1000',
    subentryCount: 0, balances: {} },
  destAccount: { exists: true, sequence: '7', balanceXlm: '100',
    subentryCount: 0, balances: {} }, ...over });

// [1/4] Payment succeeds: GO (not a guarantee) -> exactly-once
// reservation -> final gate READY FOR HUMAN SIGNING (unsigned
// handoff; the operator would sign outside Praesidium) -> simulated
// operator submission resolved by ledger evidence bound to the
// reservation (hash/ledger/op-index/sender/dest/asset/amount/memo).
let gateRun = 0;
async function stage1(ctx) {
  const payout = { sender: F.source, destination: F.destination,
    asset: 'XLM', amount: '25', memo: 'judge-path-1',
    idempotencyKey: 'judge-path-pay-1' };
  ctx.payout1 = payout;
  const verdict = validateAssurance(assuranceInput(payout, '101'),
    acctEvidence(), { nowMs: F.nowMs });
  check(verdict.verdict === 'GO' && verdict.goIsNotGuarantee === true,
    `validate must GO with goIsNotGuarantee, got ${verdict.verdict}`);
  // Fresh sequence per run: a passed gate burns its envelope in the
  // process-wide duplicate-signing registry, by design.
  const sequence = String(5000 + (++gateRun) * 10);
  const plan = { memo: payout.memo,
    networkPassphrase: F.networkPassphrase,
    steps: [{ step: 1, action: 'sender_reissues_payments',
      signer: F.source, sequenceUsed: sequence,
      xdr: buildUnsigned({ source: F.source, sequence,
        maxTimeSec: F.nowMs / 1000 + 3600,
        memo: payout.memo, networkPassphrase: F.networkPassphrase,
        operations: [S.Operation.payment({
          destination: F.destination, asset: S.Asset.native(),
          amount: payout.amount })] }),
      payments: [{ ...payout }] }] };
  const res = reservePlan(plan, ctx.guard, 'judge-path');
  check(res.reserved, 'plan must reserve exactly once');
  ctx.reservationId1 = res.reservationIds[0];
  const gate = verifyBeforeSigning(plan, { guard: ctx.guard,
    reservationIds: res.reservationIds,
    currentSequences: { [F.source]: sequence },
    states: {
      [F.source]: { exists: true, xlm: 1000, balances: { XLM: 1000 },
        trustlines: {}, subentryCount: 0 },
      [F.destination]: { exists: true, xlm: 100, balances: {},
        trustlines: {}, subentryCount: 0 } },
    expectedNetworkPassphrase: F.networkPassphrase,
    nowSeconds: F.nowMs / 1000 });
  check(gate.ok === true && gate.authorization,
    `final gate must pass untouched XDR, got "${gate.warning}"`);
  // Simulated operator submission (outside Praesidium), then the
  // production ledger-proof path settles the reservation.
  const settled = await settleReservationFromLedger(ctx.guard,
    { reservationId: ctx.reservationId1 }, HASH_OK,
    { network: 'testnet', nowMs: Date.now(),
      fetchFn: horizonFixture({ hash: HASH_OK, memo: payout.memo,
        amount: '25.0000000', ledger: 700001 }) });
  check(settled.settled === true && settled.operationIndex === 0,
    `ledger evidence must settle reservation, got ${settled.outcome}`);
  check(ctx.guard.getReservation(ctx.reservationId1).status === 'settled',
    'reservation must read back settled');
  return `validate=GO(not-a-guarantee) reserved=${short(ctx.reservationId1)} `
    + 'gate=READY_FOR_HUMAN_SIGNING(unsigned) '
    + `ledger-proof=SETTLED op=0 fixture-hash=${short(HASH_OK)}`;
}

// [2/4] Duplicate rejected — cross-channel intent protection, the
// core innovation, decided by the production PraesidiumClient
// (evaluateAttempt on the obligation store), not a fixture: the API
// attempt gets the one ALLOW claim, the worker retry and the manual
// resend of the SAME business obligation are DUPLICATE before any
// second signing, the same reference with a changed amount is
// CONFLICT with named fields, and the hash-chained decision
// receipts verify end to end.
function stage2() {
  const client = new PraesidiumClient();
  let tick = F.nowMs;
  const nextMs = () => (tick += 1000);
  const obligation = { tenantId: 'judge-path-marketplace',
    applicationId: 'payouts', businessReference: 'seller-1048-june',
    payer: F.source, beneficiary: F.destination, asset: 'XLM',
    amount: '25.0000000', network: 'testnet', memo: '' };
  const api = client.evaluateAttempt(obligation,
    { channel: 'api', nowMs: nextMs() });
  check(api.decision === 'ALLOW' && api.claimId,
    `API attempt must get the one ALLOW claim, got ${api.decision}`);
  const worker = client.evaluateAttempt(obligation,
    { channel: 'worker-retry', nowMs: nextMs() });
  check(worker.decision === 'DUPLICATE',
    `worker retry must be DUPLICATE, got ${worker.decision}`);
  const manual = client.evaluateAttempt(obligation,
    { channel: 'manual-resend', nowMs: nextMs() });
  check(manual.decision === 'DUPLICATE',
    `manual resend must be DUPLICATE, got ${manual.decision}`);
  const changed = client.evaluateAttempt(
    { ...obligation, amount: '50.0000000' },
    { channel: 'manual-resend', nowMs: nextMs() });
  check(changed.decision === 'CONFLICT'
    && changed.conflictFields.includes('amountStroops'),
    `changed amount must be CONFLICT(amountStroops), got ${changed.decision}`);
  const record = client.getAssuranceRecord(api.intentId);
  const chain = verifyDecisionChain(record.receipts);
  check(chain.ok && chain.length === 4,
    `receipt chain must verify 4 receipts, got ${JSON.stringify(chain)}`);
  return 'cross-channel: api=ALLOW(one-claim) '
    + 'worker-retry=DUPLICATE manual-resend=DUPLICATE '
    + 'changed-amount=CONFLICT(amountStroops) '
    + `receipt-chain=VERIFIED(${chain.length}) second-signing=never-reached`;
}

// [3/4] UNKNOWN investigated without reissue: response lost after
// (simulated) submission. The state machine holds UNKNOWN with no
// reissue path and no confirm-without-proof; a Horizon timeout
// proves nothing; only reservation-bound ledger evidence resolves
// it. Reissue count stays 0 throughout.
async function stage3(ctx) {
  const payout = { sender: F.source, destination: F.destination,
    asset: 'XLM', amount: '10', memo: 'judge-path-3',
    idempotencyKey: 'judge-path-pay-3' };
  const res = ctx.guard.reserve(payout, 'judge-path');
  check(res.reserved, 'UNKNOWN-stage payout must reserve');
  const machine = new RecoveryMachine(
    { id: 'judge-path-unknown', payout, nowMs: F.nowMs });
  check(machine.transition('SUBMITTED', {}, F.nowMs).ok, 'submit');
  check(machine.transition('UNKNOWN', {}, F.nowMs).ok, 'unknown');
  check(machine.transition('REISSUE_PROPOSED', {}, F.nowMs).ok === false,
    'UNKNOWN must have no reissue path');
  check(machine.transition('CONFIRMED', {}, F.nowMs).ok === false,
    'CONFIRMED without ledger proof must be refused');
  check(/do NOT reissue/.test(machine.nextAction()),
    'next action must forbid reissue');
  const reservation = { reservationId: res.reservationId,
    payout: { ...payout, amount: '10.0000000' } };
  const timedOut = await fetchHorizonSettlement(reservation,
    HASH_UNKNOWN, { network: 'testnet', nowMs: Date.now(),
      fetchFn: async () => { throw new Error('simulated timeout'); } });
  check(timedOut.settled === false && machine.state === 'UNKNOWN',
    'Horizon timeout must prove nothing; state stays UNKNOWN');
  const settled = await settleReservationFromLedger(ctx.guard,
    { reservationId: res.reservationId }, HASH_UNKNOWN,
    { network: 'testnet', nowMs: Date.now(),
      fetchFn: horizonFixture({ hash: HASH_UNKNOWN, memo: payout.memo,
        amount: '10.0000000', ledger: 700002 }) });
  check(settled.settled === true,
    `bound ledger evidence must resolve UNKNOWN, got ${settled.outcome}`);
  check(machine.transition('CONFIRMED', { ledgerProven: true },
    F.nowMs).ok, 'ledger-proven CONFIRMED must pass');
  check(machine.transition('SETTLEMENT_VERIFIED',
    { hash: HASH_UNKNOWN, operationIndex: settled.operationIndex },
    F.nowMs).ok, 'SETTLEMENT_VERIFIED must pass');
  check(machine.reissueCount === 0, 'reissue count must stay 0');
  return 'state=UNKNOWN reissue=REFUSED confirm-without-proof=REFUSED '
    + `horizon-timeout=${timedOut.outcome}(proves-nothing) `
    + 'ledger-proof=SETTLEMENT_VERIFIED reissues=0';
}

// [4/4] Failure repaired: issued-asset payment to a destination
// without a trustline fails WILL_FAIL before signing; the recovery
// planner emits an ordered unsigned repair plan (recipient adds
// trustline, then sender reissues); the staged RecoveryCase refuses
// eligibility on plan/submission alone and only reaches
// REISSUE_ELIGIBLE on fresh post-repair evidence, revalidates at
// proposal, and verifies settlement from ledger evidence.
function stage4() {
  const asset = `USDC:${F.issuer}`;
  const payout = { sender: F.source, destination: F.destination,
    asset, amount: '5', memo: 'judge-path-4',
    idempotencyKey: 'judge-path-pay-4' };
  const trustBalances = { [asset]:
    { balance: '100', limit: '1000', authorized: true } };
  const before = validateAssurance(assuranceInput(payout, '101'),
    { fetchedAtMs: F.nowMs,
      senderAccount: { exists: true, sequence: '100',
        balanceXlm: '1000', subentryCount: 1, balances: trustBalances },
      destAccount: { exists: true, sequence: '7', balanceXlm: '10',
        subentryCount: 0, balances: {} } },
    { nowMs: F.nowMs });
  check(before.verdict === 'WILL_FAIL'
    && before.reasonCodes.includes('DESTINATION_NO_TRUSTLINE'),
    `missing trustline must WILL_FAIL, got ${before.verdict}`);

  const diag = { hash: HASH_REPAIR, memo: payout.memo, source: F.source,
    operations: [{ index: 0, type: 'payment', class: 'op_no_trust',
      destination: F.destination, asset, amount: payout.amount }] };
  const plan = recoveryPlan(diag,
    { sequences: { [F.source]: '2000', [F.destination]: '3000' },
      networkPassphrase: F.networkPassphrase,
      maxTimeSec: F.nowMs / 1000 + 3600 });
  check(plan.steps.length === 2
    && plan.steps[0].action === 'recipient_adds_trustline'
    && plan.steps[0].signer === F.destination
    && plan.steps[1].action === 'sender_reissues_payments'
    && plan.steps.every(s => s.xdr && s.signed === false
      && s.requiresHumanApproval === true),
    'repair plan must be ordered, unsigned, human-approved per step');
  check(bindPlanXdr(plan, {
    expectedNetworkPassphrase: F.networkPassphrase,
    nowSeconds: F.nowMs / 1000 }).bound === true,
    'repair plan XDR must bind to plan metadata under testnet passphrase');

  const ev = nowMs => ({ nowMs, maxAgeMs: 60000,
    operatorAuthorized: true, authorizationId: 'judge-path-auth',
    sender: { account: F.source, exists: true, sequence: 100,
      ledger: 700010, fetchedAtMs: nowMs,
      balances: [{ asset, balance: '100', limit: '1000',
        authorized: true, authRequired: true }] },
    recipient: { account: F.destination, exists: true, sequence: 8,
      ledger: 700010, fetchedAtMs: nowMs,
      balances: [{ asset, balance: '0', limit: '1000',
        authorized: true, authRequired: true }] } });
  const c = new RecoveryCase(payout, 'op_no_trust', F.nowMs);
  check(c.classifyRepair(F.nowMs).state === 'REPAIR_REQUIRED', 'classify');
  check(c.proposeRepair({ operatorAuthorized: true, nowMs: F.nowMs })
    .state === 'REPAIR_PROPOSED', 'propose');
  check(c.verifyPreconditions(ev(F.nowMs)).ok === false,
    'a plan alone must prove nothing');
  check(c.recordRepairExecuted({ operatorId: 'judge-path-operator',
    repairTxHash: HASH_REPAIR, explicitAuthorization: true,
    submittedAtMs: F.nowMs }).state === 'REPAIR_EXECUTED_BY_OPERATOR',
    'simulated operator executes repair (outside Praesidium)');
  check(c.proposeReissue(ev(F.nowMs)).ok === false,
    'submitted repair must not yet allow reissue');
  check(c.verifyPreconditions(ev(F.nowMs)).state === 'REISSUE_ELIGIBLE',
    'fresh post-repair evidence must make reissue eligible');
  check(c.audit.some(e => e.to === 'REPAIR_VERIFIED' && e.accepted),
    'audit must record REPAIR_VERIFIED');
  const after = validateAssurance(assuranceInput(payout, '101'),
    { fetchedAtMs: F.nowMs,
      senderAccount: { exists: true, sequence: '100',
        balanceXlm: '1000', subentryCount: 1, balances: trustBalances },
      destAccount: { exists: true, sequence: '8', balanceXlm: '10',
        subentryCount: 1,
        balances: { [asset]: { balance: '0', limit: '1000',
          authorized: true } } } },
    { nowMs: F.nowMs });
  check(after.verdict === 'GO',
    `post-repair revalidation must GO, got ${after.verdict}`);
  check(c.proposeReissue(ev(F.nowMs)).state === 'REISSUE_PROPOSED',
    'reissue proposed unsigned after fresh revalidation');
  const tx = { hash: HASH_REPAIR, successful: true, ledger: 700011,
    source_account: F.source, memo: payout.memo };
  const ops = [{ type: 'payment', to: F.destination,
    asset_type: 'credit_alphanum4', asset_code: 'USDC',
    asset_issuer: F.issuer, amount: '5.0000000',
    source_account: F.source }];
  check(c.verifySettlement(tx, ops, F.nowMs).state
    === 'SETTLEMENT_VERIFIED', 'settlement verified from ledger evidence');
  return 'validate=WILL_FAIL(DESTINATION_NO_TRUSTLINE) '
    + 'repair-plan=[recipient_adds_trustline(unsigned),'
    + 'sender_reissues_payments(unsigned)] plan-alone=not-proof '
    + 'repair-verified(fresh-evidence) revalidate=GO '
    + 'reissue=REISSUE_PROPOSED settlement=SETTLEMENT_VERIFIED';
}

export async function runJudgePath({ log = () => {} } = {}) {
  const started = performance.now();
  log(`${JUDGE_PATH_META.name} v${JUDGE_PATH_META.version} — `
    + `${JUDGE_PATH_META.tagline}`);
  log('Problem: one payout obligation arrives through many channels '
    + 'and its outcome can be lost — paying twice or resending '
    + 'blind is the operator loss Praesidium prevents.');
  log(`Judge path: PROBLEM -> PROTECT (prevention) -> RECOVER `
    + `(recovery) -> VERIFY (evidence). 4 stages, one run. `
    + `${JUDGE_PATH_META.evidenceLabel}.`);
  log('Node only: no network, no PostgreSQL, no Rust, no keys; '
    + 'Praesidium never signs or submits.');
  const ctx = { guard: new DuplicateGuard(new MemoryGuardStore()) };
  const defs = [
    ['PROTECT — payment succeeds (validate -> reserve -> gate -> ledger proof)',
      () => stage1(ctx),
      'real testnet counterpart: TESTNET-EVIDENCE-10 S1', 'PROTECT'],
    ['PROTECT — duplicate rejected (cross-channel: ALLOW once, DUPLICATE x2, CONFLICT)',
      () => stage2(ctx),
      'real testnet counterpart: TESTNET-EVIDENCE-10 S4/S10', 'PROTECT'],
    ['RECOVER — UNKNOWN investigated, resolved by ledger proof, never reissued',
      () => stage3(ctx),
      'real testnet counterpart: TESTNET-EVIDENCE-10 S6/S7', 'RECOVER'],
    ['RECOVER+VERIFY — failure repaired (trustline repair plan -> verified reissue)',
      () => stage4(),
      'real testnet counterpart: TESTNET-EVIDENCE-10 S3', 'RECOVER+VERIFY'],
  ];
  const stages = [];
  for (let i = 0; i < defs.length; i++) {
    const [name, fn, reference, pillar] = defs[i];
    const t0 = performance.now();
    let status = 'PASS', detail;
    try { detail = await fn(); }
    catch (e) { status = 'FAIL'; detail = String(e.message || e); }
    const ms = Math.round((performance.now() - t0) * 10) / 10;
    stages.push({ n: i + 1, name, pillar, status, ms, detail,
      label: 'local simulation', testnetReference: reference });
    log(`[${i + 1}/4] ${status} ${name} (${ms.toFixed(1)}ms)`);
    log(`      ${detail}`);
    log(`      label: LOCAL SIMULATION; ${reference} `
      + '(referenced, not contacted)');
  }
  const totalMs = Math.round((performance.now() - started) * 10) / 10;
  const pass = stages.filter(s => s.status === 'PASS').length;
  const ok = pass === 4;
  log(`Result: ${pass}/4 PASS in ${(totalMs / 1000).toFixed(2)}s — `
    + (ok ? 'judge path OK.' : 'judge path FAIL.'));
  log('Evidence close: prevention left a verified receipt chain, '
    + 'recovery resolved only on ledger proof, settlement verified '
    + 'against bound hash/ledger/operation — re-checkable, not '
    + 'asserted.');
  log(`Repo: ${JUDGE_PATH_META.repo} · Demo: ${JUDGE_PATH_META.demo}`);
  log(`Testnet evidence (real, not contacted by this run): `
    + JUDGE_PATH_META.testnetReference);
  log('Honest limits: pilot 0, no independent reviewer, traction 0, '
    + 'not production-ready; this proves the controls compose and '
    + 'fail closed, not market adoption.');
  return { ...JUDGE_PATH_META, ok, pass, totalMs, stages,
    signed: false, submitted: false, networkContacted: false,
    requiresPostgres: false, requiresRust: false };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const json = process.argv.includes('--json');
  runJudgePath({ log: json ? () => {} : console.log })
    .then(r => {
      if (json) console.log(JSON.stringify(r, null, 2));
      process.exit(r.ok ? 0 : 1);
    })
    .catch(e => { console.error(e.message); process.exit(1); });
}
