#!/usr/bin/env node
// End-to-end scenario: SDK + external workflow, really running.
//
//   node scripts/demo-e2e-external.mjs          (REAL TESTNET, operator-run)
//   node scripts/demo-e2e-external.mjs -- --json
//
// One marketplace payout obligation (1 XLM, testnet, no real funds)
// arrives through three channels. Each channel's existing
// application prepares a real unsigned transaction with the Stellar
// SDK inside a SEPARATE external process
// (scripts/external-operator-workflow.mjs — the operator's app +
// wallet + signer + submitter). The three transactions carry
// DISTINCT, consecutive, valid sequence numbers (n+1, n+2, n+3) with
// identical payment details and timebounds — each is genuinely
// executable, which the unguarded control arm below proves on real
// testnet by executing two such alternatives as two separate
// payments. Praesidium (this process) checks the canonical business
// intent BEFORE signing: one ALLOW, two DUPLICATE refused before
// they can reach a signer, a changed amount is CONFLICT. Only the
// ALLOW unsigned XDR is handed to the external workflow, which signs
// and submits to Horizon testnet while the response is withheld
// from the caller: that is a response-loss-after-submission model,
// NOT a network-failure test (no network fault is injected). The
// outcome is held UNKNOWN, blind retry is refused, and settlement is
// then proven from real Horizon ledger evidence bound to the intent.
//
// Non-custodial boundary, enforced by construction: this process
// holds no keys, never signs, never submits — it only evaluates
// intent, hands unsigned XDR across the boundary, and reads public
// ledger evidence. Disposable testnet keys exist only inside the
// external process and die with it. Evidence is written to
// docs/e2e-external-workflow-evidence.json (public hashes only).
// Exit 2 = NOT RUN (testnet prerequisite unreachable), never faked.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CrossChannelIntentGuard, MemoryIntentStore,
  verifyDecisionChain } from '../src/cross-channel-intent.mjs';
import { stroopsExact } from '../src/engines/guard.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HORIZON = 'https://horizon-testnet.stellar.org';
const SECRET_RE = /\bS[A-Z2-7]{55}\b/;
const check = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Bind real Horizon evidence to the reserved obligation, or refuse. */
export function verifyLedgerEvidence(tx, operations, obligation) {
  const errors = [];
  if (!tx || tx.successful !== true) errors.push('tx not successful');
  if (tx?.source_account !== obligation.sender)
    errors.push('source does not match obligation sender');
  if ((tx?.memo ?? '') !== obligation.memo)
    errors.push('memo does not match obligation');
  const pays = (operations ?? []).filter(o => o.type === 'payment');
  if (pays.length !== 1) errors.push(`expected 1 payment op, got ${pays.length}`);
  if (!Number.isSafeInteger(tx?.ledger) || tx.ledger <= 0)
    errors.push('ledger missing or malformed');
  if (tx?.hash != null && !/^[0-9a-f]{64}$/i.test(String(tx.hash)))
    errors.push('tx hash malformed');
  const p = pays[0];
  if (p) {
    if (p.to !== obligation.destination)
      errors.push('destination does not match obligation');
    if (p.from != null && p.from !== obligation.sender)
      errors.push('operation source does not match obligation sender');
    // Asset identity exact: native only for XLM; issued assets must
    // match code AND issuer (obligation.asset = 'CODE:ISSUER').
    const [code, issuer] = String(obligation.asset ?? '').split(':');
    const assetOk = obligation.asset === 'XLM'
      ? p.asset_type === 'native'
      : p.asset_type !== 'native' && p.asset_code === code
        && !!issuer && p.asset_issuer === issuer;
    if (!assetOk) errors.push('asset/issuer does not match obligation');
    // Exact stroops (BigInt): Number() collapses 1-stroop differences
    // near the int64 ceiling and accepts malformed amounts.
    const got = stroopsExact(p.amount), want = stroopsExact(obligation.amount);
    const MAX = 9223372036854775807n;
    if (got === null || want === null || got <= 0n || want <= 0n
        || got > MAX || want > MAX)
      errors.push('amount malformed or outside int64 stroop range');
    else if (got !== want)
      errors.push('amount does not match obligation (exact stroops)');
  }
  return { ok: errors.length === 0, errors,
    operationMatches: errors.length === 0 };
}

async function horizonJson(path) {
  const r = await fetch(`${HORIZON}${path}`);
  return { status: r.status, ok: r.ok,
    body: await r.json().catch(() => null) };
}

export async function runE2eExternal({ writeEvidence = true } = {}) {
  const child = spawn(process.execPath,
    [join(ROOT, 'scripts/external-operator-workflow.mjs')],
    { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const queue = [];
  const waiters = [];
  lines.on('line', line => {
    check(!SECRET_RE.test(line), 'secret leaked across process boundary');
    const msg = JSON.parse(line);
    if (waiters.length) waiters.shift()(msg); else queue.push(msg);
  });
  const next = () => queue.length
    ? Promise.resolve(queue.shift())
    : new Promise(res => waiters.push(res));
  const ask = async req => {
    child.stdin.write(JSON.stringify(req) + '\n');
    const msg = await next();
    if (msg.type === 'error')
      throw new Error(`external workflow: ${msg.detail}`);
    return msg;
  };
  try {
    const ready = await next();
    if (ready.type === 'error') {
      const e = new Error(`NOT RUN: ${ready.detail}`);
      e.notRun = true; throw e;
    }
    check(ready.network === 'testnet', 'external workflow must be testnet');
    const runId = Date.now().toString(36);
    const obligation = Object.freeze({
      tenantId: 'marketplace-1',
      obligationId: `seller-1048-e2e-${runId}`,
      sender: ready.sender, destination: ready.destination,
      asset: 'XLM', amount: '1', network: 'testnet',
      memo: `seller-1048-${runId}`.slice(0, 28),
    });
    const guard = new CrossChannelIntentGuard(new MemoryIntentStore());
    const steps = [];

    // Three channels: real SDK preparation in the external process,
    // Praesidium decision here, before any signing.
    const channels = ['api', 'worker-retry', 'manual-retry'];
    const decisions = [];
    for (const channel of channels) {
      // Identical amount/memo/timebounds; only the sequence number
      // differs, allocated consecutively by the external workflow.
      const prepared = await ask({ cmd: 'prepare', account: 'sender',
        amount: '1', memo: obligation.memo, validForSeconds: 300 });
      check(prepared.signatures === 0, 'prepared tx must be unsigned');
      const d = guard.evaluate(obligation, { channel });
      decisions.push({ channel, ...d, unsignedXdr: prepared.unsignedXdr,
        preparedHash: prepared.hash, sequence: prepared.sequence });
    }
    check(new Set(decisions.map(d => d.preparedHash)).size === 3,
      'three distinct valid SDK transactions');
    const seqs = decisions.map(d => BigInt(d.sequence));
    check(seqs[1] === seqs[0] + 1n && seqs[2] === seqs[0] + 2n,
      'three consecutive valid sequence numbers (n+1, n+2, n+3)');
    const allows = decisions.filter(d => d.decision === 'ALLOW');
    const dups = decisions.filter(d => d.decision === 'DUPLICATE');
    check(allows.length === 1 && dups.length === 2,
      'exactly one ALLOW across three channels');
    steps.push({ moment: 'three channels, one obligation',
      result: 'ONE_ALLOW_TWO_DUPLICATE_BEFORE_SIGNING',
      detail: 'Each channel prepared a real unsigned SDK transaction '
        + 'in the external process with a distinct consecutive valid '
        + `sequence (${seqs.join(', ')}), identical payment details `
        + 'and timebounds; Praesidium allowed one claim and refused '
        + 'two duplicates before signing.' });

    // Changed amount under the same obligation: CONFLICT, never signed.
    const conflictPrep = await ask({ cmd: 'prepare', account: 'sender',
      amount: '2', memo: obligation.memo, validForSeconds: 300 });
    const conflict = guard.evaluate({ ...obligation, amount: '2' },
      { channel: 'api' });
    check(conflict.decision === 'CONFLICT', 'changed amount is CONFLICT');
    check(conflictPrep.signatures === 0, 'conflict tx stays unsigned');
    steps.push({ moment: 'retry with changed amount', result: 'CONFLICT',
      detail: '2 XLM under the same obligation is CONFLICT against '
        + 'the reserved 1 XLM; it never reaches the signer.' });

    // Only the ALLOW unsigned XDR crosses to the external signer,
    // which signs + submits to Horizon testnet; response discarded.
    const winner = allows[0];
    const submitted = await ask({ cmd: 'sign-and-submit',
      unsignedXdr: winner.unsignedXdr, discardResponse: true });
    check(submitted.responseDiscarded === true, 'response discarded');
    check(submitted.hash === winner.preparedHash,
      'submitted hash is the ALLOW transaction');
    check(guard.transition(winner.intentId, 'SUBMITTED',
      { claimId: winner.claimId, txHash: submitted.hash }).ok,
      'submission recorded');
    check(guard.transition(winner.intentId, 'UNKNOWN',
      { claimId: winner.claimId }).state === 'UNKNOWN',
      'discarded response -> UNKNOWN');
    check(guard.evaluate(obligation, { channel: 'manual-retry' })
      .decision === 'UNKNOWN', 'UNKNOWN forbids blind retry');
    steps.push({ moment: 'external sign + submit, response withheld',
      result: 'UNKNOWN_HELD_NO_BLIND_RETRY',
      detail: 'The external workflow signed and submitted to Horizon '
        + 'testnet and the transaction succeeded there, but the '
        + 'outcome was deliberately withheld from the caller — a '
        + 'response-loss-after-submission model, not a '
        + 'network-failure test. Praesidium held UNKNOWN and '
        + 'refused retry.' });

    // Recovery from real ledger evidence, bound to the intent.
    let tx = null, operations = [];
    for (let i = 0; i < 30 && !tx; i++) {
      const r = await horizonJson(`/transactions/${submitted.hash}`);
      if (r.ok) {
        tx = r.body;
        const ops = await horizonJson(
          `/transactions/${submitted.hash}/operations?limit=200`);
        operations = ops.body?._embedded?.records ?? [];
      } else await sleep(1500);
    }
    check(tx, 'transaction must appear on Horizon testnet');
    const bound = verifyLedgerEvidence(tx, operations, obligation);
    check(bound.ok, `ledger evidence must bind: ${bound.errors.join('; ')}`);
    const recovered = guard.transition(winner.intentId, 'RECOVER',
      { evidence: { found: true, complete: true,
        operationMatches: bound.operationMatches,
        successful: tx.successful, hash: submitted.hash,
        ledger: tx.ledger, sourcesAgree: true } });
    check(recovered.ok && recovered.state === 'SETTLED',
      'real ledger evidence settles exactly once');
    check(guard.evaluate(obligation, { channel: 'api' })
      .decision === 'DUPLICATE', 'settled obligation stays duplicate');
    const receipts = guard.receipts();
    check(verifyDecisionChain(receipts).ok, 'receipt chain verifies');

    // Exactly one successful payment for this memo on the ledger.
    const acctTxs = await horizonJson(
      `/accounts/${obligation.sender}/transactions?limit=200&order=desc&include_failed=true`);
    const memoTxs = (acctTxs.body?._embedded?.records ?? [])
      .filter(t => (t.memo ?? '') === obligation.memo);
    check(memoTxs.filter(t => t.successful).length === 1,
      'exactly one successful ledger payment for the obligation');
    steps.push({ moment: 'settlement proven from Horizon ledger',
      result: 'SETTLED_EXACTLY_ONCE_REAL_TESTNET',
      detail: `Horizon testnet ledger ${tx.ledger} proves the single `
        + '1 XLM payment; duplicates and conflict never settled.' });

    // CONTROL ARM — no Praesidium. Two alternative transactions for
    // the same business obligation, distinct consecutive valid
    // sequences on a second operator account, are signed and
    // submitted by the external workflow with no guard evaluation:
    // both execute on real testnet as two separate payments. This
    // proves the duplicate alternatives above were genuinely
    // executable, not same-sequence copies that could never settle.
    const controlMemo = `${obligation.memo}-ctl`.slice(0, 28);
    const controlPrepared = [];
    for (const channel of ['api', 'worker-retry']) {
      const prepared = await ask({ cmd: 'prepare', account: 'control',
        amount: '1', memo: controlMemo, validForSeconds: 300 });
      check(prepared.signatures === 0, 'control tx must be unsigned');
      controlPrepared.push({ channel, ...prepared });
    }
    const controlSeqs = controlPrepared.map(c => BigInt(c.sequence));
    check(controlSeqs[1] === controlSeqs[0] + 1n,
      'control alternatives carry consecutive valid sequences');
    const controlSubmitted = [];
    for (const c of controlPrepared) {
      const r = await ask({ cmd: 'sign-and-submit',
        unsignedXdr: c.unsignedXdr, discardResponse: false });
      check(r.successful === true && r.hash === c.hash,
        'unguarded alternative executes successfully');
      controlSubmitted.push({ channel: c.channel, hash: r.hash,
        sequence: c.sequence, ledger: r.ledger });
    }
    const controlTxs = await horizonJson(
      `/accounts/${ready.controlSender}/transactions?limit=200&order=desc&include_failed=true`);
    const controlMemoTxs = (controlTxs.body?._embedded?.records ?? [])
      .filter(t => (t.memo ?? '') === controlMemo);
    check(controlMemoTxs.filter(t => t.successful).length === 2,
      'without Praesidium both alternatives settle as two payments');
    steps.push({ moment: 'control arm: same obligation, no guard',
      result: 'TWO_ALTERNATIVES_BOTH_EXECUTED_WITHOUT_PRAESIDIUM',
      detail: 'On a second operator account, two alternative '
        + 'transactions with distinct consecutive valid sequences '
        + `(${controlSeqs.join(', ')}) were signed and submitted `
        + 'with no Praesidium evaluation: both settled on Horizon '
        + 'testnet as two separate 1 XLM payments for the same '
        + 'obligation. With Praesidium, the equivalents were '
        + 'refused DUPLICATE before signing.' });

    const evidence = {
      scenario: 'One payout, three channels, external SDK workflow',
      label: 'REAL TESTNET (operator-run; disposable friendbot '
        + 'accounts, no real funds; withheld outcome is a '
        + 'response-loss-after-submission model, not a '
        + 'network-failure test; pilot 0, not independent '
        + 'validation)',
      at: new Date().toISOString(),
      obligation: { tenantId: obligation.tenantId,
        obligationId: obligation.obligationId,
        sender: obligation.sender, destination: obligation.destination,
        asset: 'XLM', amount: '1', memo: obligation.memo },
      decisions: decisions.map(d => ({ channel: d.channel,
        decision: d.decision, preparedHash: d.preparedHash,
        sequence: d.sequence })),
      sequenceProof: 'Three channel transactions carry distinct '
        + 'consecutive valid sequences with identical payment '
        + 'details and timebounds; the control arm proves such '
        + 'alternatives execute as separate payments unguarded.',
      controlArm: { guardApplied: false,
        sender: ready.controlSender, memo: controlMemo,
        submitted: controlSubmitted,
        successfulPaymentsForObligation: 2,
        note: 'No Praesidium evaluation: both alternative '
          + 'transactions settled on real testnet.' },
      timeoutModel: 'response-loss-after-submission: transaction '
        + 'genuinely submitted and successful on Horizon, outcome '
        + 'deliberately withheld from the caller; not a '
        + 'network-failure test, no network fault injected',
      conflictDecision: conflict.decision,
      unknownHeld: true, blindRetryRefused: true,
      settledTxHash: submitted.hash, ledger: tx.ledger,
      horizon: `${HORIZON}/transactions/${submitted.hash}`,
      explorer: `https://stellar.expert/explorer/testnet/tx/${submitted.hash}`,
      successfulPaymentsForObligation: 1,
      receipts: receipts.length, receiptChainVerified: true,
      boundary: { praesidiumHoldsKeys: false,
        signedByPraesidium: 0, submittedByPraesidium: 0,
        signerProcess: 'scripts/external-operator-workflow.mjs '
          + '(separate OS process; disposable testnet keys in its '
          + 'memory only, never exported)' },
      steps,
      verdict: 'SDK prepares, external wallet signs and submits, '
        + 'Horizon records — Praesidium reserved the obligation '
        + 'once across channels, held UNKNOWN, and proved '
        + 'settlement from ledger evidence, holding no keys.',
    };
    if (writeEvidence)
      writeFileSync(join(ROOT,
        'docs/e2e-external-workflow-evidence.json'),
        JSON.stringify(evidence, null, 2) + '\n');
    return evidence;
  } finally {
    try { child.stdin.write(JSON.stringify({ cmd: 'quit' }) + '\n'); }
    catch {}
    child.stdin.end();
    setTimeout(() => child.kill(), 3000).unref();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const r = await runE2eExternal();
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(r, null, 2));
    } else {
      console.log(`E2E EXTERNAL — ${r.scenario}`);
      console.log(r.label);
      for (const s of r.steps)
        console.log(`[${s.moment}] ${s.result}\n  ${s.detail}`);
      console.log(`TX ${r.settledTxHash} ledger ${r.ledger}`);
      console.log(r.horizon);
      console.log(`VERDICT: ${r.verdict}`);
    }
  } catch (e) {
    console.error(e.notRun ? e.message : `FAIL: ${e.message}`);
    process.exit(e.notRun ? 2 : 1);
  }
}
