// Real-engine browser demo (28 Dec 2026).
//
// The guided demo, the Protect form and the activity table run the
// production decision engine in the browser: PraesidiumClient on
// the in-memory obligation store (src/obligation.mjs +
// src/obligation-store-core.mjs), deciding through the same
// decideIntent reducer and sealing the same hash-chained decision
// receipts as the Node/PostgreSQL deployment. There is no second
// simulation classifier: press the channels in any order and the
// ALLOW / DUPLICATE / CONFLICT / UNKNOWN / SETTLED outcomes are
// whatever the product code decides.
//
// What is simulated is only the payment itself: the obligation is
// a demo payout, no wallet signs, no transaction is submitted, no
// money moves, and the "ledger evidence" that resolves UNKNOWN is
// fabricated demo evidence fed to the real verifySettlement path
// (labelled SIMULATION wherever shown; it proves the workflow, not
// a settlement). Recorded testnet evidence is separate and real.
import { PraesidiumClient } from '../src/obligation.mjs';
import { MemoryObligationStore }
  from '../src/obligation-store-core.mjs';
import { verifyDecisionChain } from '../src/cross-channel-intent.mjs';
import { sha256Hex } from '../src/sha256.mjs';

export const ENGINE_DEMO_LABEL =
  'REAL ENGINE · SIMULATION payment — no money moves';

// Checksum-valid test vectors only — not anyone's funded accounts.
export const DEMO_PAYER =
  'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
export const DEMO_RECIPIENT =
  'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H';
export const DEMO_ISSUER =
  'GABAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEJXA';
export const DEMO_TENANT = 'demo-marketplace';

// Canonical simulated business payment. Every judge surface uses
// this identity; recorded testnet evidence is a separate 1 XLM
// execution and is never relabelled as this 250 USDC scenario.
export const CANONICAL_PAYMENT = Object.freeze({
  id: 'seller-1048-june', recipientName: 'Seller 1048',
  recipient: DEMO_RECIPIENT, asset: 'USDC', amount: '250.00',
  changedAmount: '500.00', environment: 'SIMULATION',
});

const canonicalInput = (overrides = {}) => ({
  tenantId: DEMO_TENANT, applicationId: 'payouts',
  businessReference: CANONICAL_PAYMENT.id, payer: DEMO_PAYER,
  beneficiary: CANONICAL_PAYMENT.recipient,
  asset: `USDC:${DEMO_ISSUER}`, amount: CANONICAL_PAYMENT.amount,
  network: 'testnet', memo: '', ...overrides,
});

/**
 * One interactive engine session over the canonical obligation.
 * attempt(channel) re-presents the payout exactly as that channel
 * would; the first attempt in ANY order gets the one ALLOW, later
 * identical attempts DUPLICATE (or UNKNOWN while the outcome is
 * uncertain), changed terms CONFLICT. loseResponse() records a
 * simulated submission whose response never arrived (UNKNOWN,
 * fail-closed); settleWithSimulatedEvidence() feeds fabricated
 * demo ledger evidence to the real verifySettlement path.
 */
export function createEngineDemoSession({ nowMs = null } = {}) {
  const client = new PraesidiumClient(
    { store: new MemoryObligationStore() });
  let tick = nowMs ?? Date.now();
  const nextMs = () => (tick += 1000);
  let obligationId = null;
  const obligationIds = [];
  // The try-it panel is about ONE canonical obligation. Track it
  // separately so a Protect-form attempt under a different
  // reference cannot unlock (or settle) the canonical story.
  let canonicalId = null;
  let canonicalClaimId = null;
  let claimId = null;
  let submitted = false;
  const log = [];
  // Fabricated demo evidence identity, derived from the obligation
  // so it is stable per session and obviously not a real tx hash
  // anyone could look up as settlement proof.
  const targetId = () => canonicalId ?? obligationId;
  const stateOf = id => (id
    ? client.getAssuranceRecord(id)?.guardRecord?.state ?? null
    : null);
  const simHash = () => sha256Hex(
    'praesidium/demo-simulated-ledger-evidence\n'
    + (targetId() ?? CANONICAL_PAYMENT.id));
  const SIM_LEDGER = 42424242;

  function attempt(channel, overrides = {}) {
    const input = canonicalInput(overrides);
    const r = client.evaluateAttempt(input,
      { channel, nowMs: nextMs() });
    if (r.intentId) { obligationId = r.intentId;
      if (!obligationIds.includes(r.intentId))
        obligationIds.push(r.intentId);
      if (input.businessReference === CANONICAL_PAYMENT.id)
        canonicalId = r.intentId; }
    if (r.decision === 'ALLOW' && r.claimId) { claimId = r.claimId;
      if (input.businessReference === CANONICAL_PAYMENT.id)
        canonicalClaimId = r.claimId; }
    const entry = { kind: 'attempt', channel,
      decision: r.decision, reasonCode: r.reasonCode ?? null,
      conflictFields: r.conflictFields ?? [], state: r.state ?? null,
      errors: r.errors ?? null,
      receiptHash: r.receipt?.receiptHash ?? null,
      seq: r.receipt?.seq ?? null };
    log.push(entry);
    return { ...r, entry };
  }

  function attemptForm({ recipient, asset, amount, reference, memo }) {
    return attempt('dashboard-form', {
      businessReference: String(reference ?? '').trim(),
      beneficiary: recipient,
      asset: asset === 'USDC' ? `USDC:${DEMO_ISSUER}` : asset,
      amount, memo: memo ?? '',
    });
  }

  function loseResponse() {
    const id = targetId();
    const claim = canonicalId ? canonicalClaimId : claimId;
    if (!id || !claim)
      return { ok: false, decision: 'HOLD',
        reasonCode: 'NO_CLAIM_YET',
        detail: 'No channel has been allowed yet, so there is no '
          + 'submission whose response could be lost. Press a '
          + 'channel first.' };
    if (stateOf(id) === 'UNKNOWN'
        || (submitted && stateOf(id) !== 'SETTLED'))
      return { ok: false, decision: 'UNKNOWN',
        reasonCode: 'ALREADY_UNKNOWN',
        detail: 'The outcome is already UNKNOWN. It stays '
          + 'fail-closed until ledger evidence resolves it — '
          + 'never a blind retry.' };
    if (stateOf(id) === 'SETTLED')
      return { ok: false, decision: 'HOLD',
        reasonCode: 'ALREADY_SETTLED',
        detail: 'This obligation is already settled on evidence; '
          + 'there is no uncertain submission to lose. Reset the '
          + 'session to run the story again.' };
    const r = client.recordSubmission(id,
      { claimId: claim, txHash: simHash(), uncertain: true,
        channel: 'recovery', nowMs: nextMs() });
    if (r.ok) submitted = true;
    const entry = { kind: 'unknown', channel: 'recovery',
      decision: r.ok ? 'UNKNOWN' : 'HOLD',
      reasonCode: r.reasonCode ?? null, state: r.state ?? null,
      receiptHash: r.receipt?.receiptHash ?? null,
      seq: r.receipt?.seq ?? null };
    log.push(entry);
    return { ...r, entry };
  }

  function settleWithSimulatedEvidence() {
    const id = targetId();
    if (!id)
      return { status: 'UNVERIFIED', outcome: 'NO_OBLIGATION',
        entry: null,
        detail: 'No attempt yet — nothing to settle.' };
    // Evidence may only resolve an UNKNOWN outcome. Settling a
    // merely-claimed (or already-settled) obligation must not
    // write a log entry — an earlier version logged a false
    // UNKNOWN decision here. Fail closed, log nothing.
    if (stateOf(id) !== 'UNKNOWN')
      return { status: 'UNVERIFIED', outcome: 'NOT_UNKNOWN',
        reasonCode: `NOT_UNKNOWN_${stateOf(id) ?? 'NONE'}`,
        entry: null,
        detail: 'Simulated ledger evidence can only resolve an '
          + 'UNKNOWN outcome. Press a channel, lose the response, '
          + 'then present evidence.' };
    const r = client.verifySettlement(id, {
      found: true, complete: true, operationMatches: true,
      hash: simHash(), ledger: SIM_LEDGER, successful: true,
    }, { channel: 'ledger-evidence', nowMs: nextMs() });
    const settled = r.status === 'VERIFIED';
    const entry = { kind: 'settle', channel: 'ledger-evidence',
      decision: settled ? 'SETTLED' : 'UNKNOWN',
      reasonCode: r.reasonCode ?? null,
      state: settled ? 'SETTLED' : null,
      receiptHash: r.transition?.receipt?.receiptHash ?? null,
      seq: r.transition?.receipt?.seq ?? null };
    log.push(entry);
    return { ...r, entry, simulatedEvidence: {
      hash: simHash(), ledger: SIM_LEDGER, environment: 'SIMULATION',
    } };
  }

  // The receipt chain is store-global (seq + prev-hash across
  // obligations). Verifying only the LAST obligation's subset
  // read as INVALID (seq gap) after a second reference was
  // presented; verify the whole session chain in seq order.
  const chainOf = id =>
    client.getAssuranceRecord(id)?.receipts ?? [];
  const receipts = () => obligationIds.flatMap(chainOf)
    .sort((a, b) => a.seq - b.seq);
  const verifyChain = () => {
    const chain = receipts();
    if (!chain.length)
      return { ok: false, length: 0, head: '0'.repeat(64),
        detail: 'no receipts yet — press a channel first' };
    return { ...verifyDecisionChain(chain),
      obligations: obligationIds.length };
  };
  const state = () => stateOf(obligationId);
  // State of the canonical try-it obligation only (null until a
  // channel/form attempt presents seller-1048-june).
  const canonicalState = () => stateOf(canonicalId);

  return {
    attempt, attemptForm, loseResponse, settleWithSimulatedEvidence,
    receipts, state, canonicalState, log,
    get obligationId() { return obligationId; },
    verifyChain,
    // Tamper demonstration: flip one decision in a COPY of the
    // chain; the production verifier must reject it while the
    // untouched chain verifies.
    tamperCheck() {
      const chain = receipts();
      if (!chain.length)
        return { ok: false, detail: 'no receipts yet — press a '
          + 'channel first', genuine: verifyChain() };
      const copy = chain.map(r => ({ ...r }));
      copy[0] = { ...copy[0],
        decision: copy[0].decision === 'ALLOW' ? 'DUPLICATE' : 'ALLOW' };
      return { genuine: verifyChain(),
        tampered: verifyDecisionChain(copy) };
    },
  };
}

export const JUDGE_DEMO_STATUSES = {
  ALLOW: 'One execution attempt is permitted.',
  DUPLICATE: 'The same business payment has already been claimed; this attempt is blocked.',
  DUPLICATE_RISK: 'Multiple equivalent payment attempts could execute without protection.',
  CONFLICT: 'The same payment identity has different material payment details.',
  UNKNOWN: 'Submission may have occurred, but settlement is not yet confirmed.',
  SETTLED: 'Ledger evidence confirms settlement.',
};
export const JUDGE_DEMO_STATUS_LABELS = {
  ALLOW: 'ALLOW', DUPLICATE: 'DUPLICATE',
  DUPLICATE_RISK: 'DUPLICATE RISK', CONFLICT: 'CONFLICT',
  UNKNOWN: 'UNKNOWN', SETTLED: 'SETTLED',
};

/**
 * The six-step guided walkthrough, computed by running the real
 * engine through the story (fresh session per call). Step 2 is the
 * unprotected counterfactual model — labelled SIMULATION — MODEL,
 * the only step no engine decides, because without protection
 * there is no decision to make.
 */
export function runJudgeDemo({ nowMs = null } = {}) {
  // Computed when called (the dashboard calls this on the Start
  // click, so receipts carry the click-time clock, not a fixed
  // page-load clock). Pass nowMs only for reproducible tests.
  const s = createEngineDemoSession({ nowMs });
  const p = CANONICAL_PAYMENT;
  const first = s.attempt('api');
  const worker = s.attempt('worker-retry');
  const manual = s.attempt('manual-resend');
  const conflict = s.attempt('manual-resend',
    { amount: p.changedAmount });
  const lost = s.loseResponse();
  const heldRetry = s.attempt('worker-retry');
  const settled = s.settleWithSimulatedEvidence();
  const chain = s.verifyChain();
  const steps = [
    { title: 'Original marketplace payout', env: ENGINE_DEMO_LABEL,
      status: first.decision, channel: 'API',
      receiptHash: first.receipt?.receiptHash ?? null,
      text: `${p.id}: ${p.amount} ${p.asset} to ${p.recipientName}. The same decision engine as the test suite, running in your browser (single-process demo store), validated the obligation and gave this attempt the one execution claim (${first.decision}, receipt #${first.receipt.seq}).` },
    { title: 'Duplicate execution risk without protection',
      env: 'SIMULATION — MODEL', status: 'DUPLICATE_RISK',
      channel: 'Worker Retry + Manual Retry', receiptHash: null,
      text: `Without a shared claim, retries of ${p.id} can become separate valid Stellar transactions and could pay ${p.amount} ${p.asset} more than once. This is duplicate risk, not an uncertain settlement outcome.` },
    { title: 'One ALLOW and two DUPLICATE decisions',
      env: ENGINE_DEMO_LABEL,
      status: worker.decision === 'DUPLICATE'
        && manual.decision === 'DUPLICATE' ? 'DUPLICATE' : worker.decision,
      channel: 'API · Worker Retry · Manual Retry',
      receiptHash: manual.receipt?.receiptHash ?? null,
      text: `For ${p.id}, API received ${first.decision}. Worker Retry received ${worker.decision} and Manual Retry received ${manual.decision} from the same engine — both stop before signing, each with its own chained receipt.` },
    { title: 'Changed payment details produce CONFLICT',
      env: ENGINE_DEMO_LABEL, status: conflict.decision,
      channel: 'Manual Retry',
      receiptHash: conflict.receipt?.receiptHash ?? null,
      text: `${p.id} returns as ${p.changedAmount} ${p.asset} instead of ${p.amount} ${p.asset}. The engine answered ${conflict.decision} (${(conflict.conflictFields ?? []).join(', ')}) — same identity, changed material details, a person must review it.` },
    { title: 'Response loss after submission produces UNKNOWN',
      env: ENGINE_DEMO_LABEL, status: lost.entry.decision,
      channel: 'Recovery',
      receiptHash: heldRetry.receipt?.receiptHash ?? null,
      text: `The response for ${p.id} is lost after submission. The engine holds UNKNOWN and a worker retry during UNKNOWN is answered ${heldRetry.decision} — retry remains blocked while RECOVER looks for ledger evidence. UNKNOWN is neither failed nor settled.` },
    { title: 'Ledger evidence resolves the payment to SETTLED',
      env: ENGINE_DEMO_LABEL,
      status: settled.status === 'VERIFIED' ? 'SETTLED' : settled.status,
      channel: 'Ledger evidence',
      receiptHash: settled.entry.receiptHash,
      text: `Simulated ledger evidence fed to the real VERIFY path settles ${p.id}: ${p.amount} ${p.asset} to ${p.recipientName} in this simulation. The ${chain.length}-receipt hash chain verifies (${chain.ok ? 'chain OK' : 'chain BROKEN'}). Recorded testnet evidence below is separate and real.` },
  ];
  const expected = ['ALLOW', 'DUPLICATE_RISK', 'DUPLICATE',
    'CONFLICT', 'UNKNOWN', 'SETTLED'];
  const out = steps.map((step, i) => ({ ...step, paymentId: p.id,
    recipient: p.recipientName, asset: p.asset, amount: p.amount,
    changedAmount: p.changedAmount,
    expected: expected[i], pass: step.status === expected[i],
    statusLabel: JUDGE_DEMO_STATUS_LABELS[step.status] ?? step.status }));
  out.session = s; // guided VERIFY operates on this session's chain
  return out;
}

/**
 * Guided scenario for the dashboard scenario section: same engine,
 * dashboard status vocabulary (ready/blocked/unknown/verified).
 */
export function runDemoScenario() {
  const s = createEngineDemoSession({ nowMs: Date.UTC(2026, 5, 30, 9, 30) });
  const p = CANONICAL_PAYMENT;
  const first = s.attempt('api');
  const duplicate = s.attempt('worker-retry');
  const typo = s.attempt('manual-resend',
    { beneficiary: DEMO_RECIPIENT.slice(0, -1) + 'A' });
  const lost = s.loseResponse();
  const settled = s.settleWithSimulatedEvidence();
  const map = { ALLOW: 'ready', DUPLICATE: 'blocked',
    CONFLICT: 'attention', HOLD: 'blocked', UNKNOWN: 'unknown' };
  return [
    { step: '1. VALIDATE', env: ENGINE_DEMO_LABEL,
      status: map[first.decision] ?? 'blocked',
      receiptHash: first.receipt?.receiptHash ?? null,
      text: `Payout ${p.id} for ${p.amount} ${p.asset}: the decision engine validated the obligation (StrKey checksum included) and answered ${first.decision} — the one execution claim.` },
    { step: '2. PROTECT', env: ENGINE_DEMO_LABEL,
      status: map[duplicate.decision] ?? 'blocked',
      receiptHash: duplicate.receipt?.receiptHash ?? null,
      text: `The same obligation through the worker channel is answered ${duplicate.decision} before signing — through this gate and store the seller cannot be paid twice for this obligation; a manual/out-of-gate payment or a new reference is outside that boundary.` },
    { step: '3. VALIDATE (typo guard, same payout)',
      env: ENGINE_DEMO_LABEL,
      status: map[typo.decision] ?? 'blocked', receiptHash: null,
      text: `One changed character in the address fails the StrKey checksum inside the engine's canonicalization: ${typo.decision} (${typo.reasonCode}), nothing claimed, nothing signed.` },
    { step: '4. RECOVER', env: ENGINE_DEMO_LABEL,
      status: map[lost.entry.decision] ?? 'unknown',
      receiptHash: lost.entry.receiptHash,
      text: 'The simulated submission response never comes back: outcome UNKNOWN, held fail-closed. The real investigation below queries Horizon by transaction hash. Never blindly resend.' },
    { step: '5. VERIFY', env: ENGINE_DEMO_LABEL,
      status: settled.status === 'VERIFIED' ? 'verified' : 'unknown',
      receiptHash: settled.entry.receiptHash,
      text: 'Simulated ledger evidence through the real VERIFY path settles this simulated payout, so the correct action is to do nothing. Real settlement proof is the Horizon investigation and the recorded testnet evidence — not this demo payment.' },
  ];
}

/**
 * Activity rows generated by running the engine (fixed clock, so
 * receipts are reproducible): each row is the outcome of an actual
 * session, labelled SIMULATION. No hardcoded status table.
 */
export function buildDemoActivity() {
  const base = Date.UTC(2026, 5, 30, 9, 14);
  const rows = [];
  const add = (minute, row, run) => {
    const s = createEngineDemoSession({ nowMs: base + minute * 60000 });
    const out = run(s);
    rows.push({ ...row, status: out.status,
      ts: `2026-06-30 09:${String(14 + minute).padStart(2, '0')}`,
      evidence: out.receiptHash
        ? `receipt:${out.receiptHash.slice(0, 12)}` : null,
      environment: 'SIMULATION' });
  };
  const input = (ref, recipient, amount, asset = 'USDC') => ({
    businessReference: ref, beneficiary: recipient,
    asset: asset === 'USDC' ? `USDC:${DEMO_ISSUER}` : asset, amount });
  add(0, { ref: 'seller-1042-june', channel: 'API',
    recipient: DEMO_RECIPIENT, amount: '250.00', asset: 'USDC' }, s => {
    s.attempt('api', input('seller-1042-june', DEMO_RECIPIENT, '250.00'));
    s.loseResponse();
    const r = s.settleWithSimulatedEvidence();
    return { status: r.status === 'VERIFIED' ? 'verified' : 'unknown',
      receiptHash: r.entry.receiptHash };
  });
  add(1, { ref: 'seller-1043-june', channel: 'API',
    recipient: DEMO_ISSUER, amount: '180.50', asset: 'USDC' }, s => {
    const r = s.attempt('api',
      input('seller-1043-june', DEMO_ISSUER, '180.50'));
    return { status: r.decision === 'ALLOW' ? 'ready' : 'blocked',
      receiptHash: r.receipt?.receiptHash };
  });
  add(1, { ref: 'seller-1044-june', channel: 'Worker retry',
    recipient: 'GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQHGPC',
    amount: '320.00', asset: 'USDC' }, s => {
    const inp = input('seller-1044-june',
      'GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQHGPC',
      '320.00');
    s.attempt('api', inp);
    const r = s.attempt('worker-retry', inp);
    return { status: r.decision === 'DUPLICATE' ? 'blocked' : 'ready',
      receiptHash: r.receipt?.receiptHash };
  });
  add(2, { ref: 'seller-1045-june', channel: 'Manual resend',
    recipient: 'GACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAJJHP',
    amount: '95.25', asset: 'USDC' }, s => {
    const inp = input('seller-1045-june',
      'GACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAJJHP',
      '95.25');
    s.attempt('api', inp);
    s.loseResponse();
    const r = s.attempt('manual-resend', inp);
    return { status: r.decision === 'UNKNOWN' ? 'unknown' : 'blocked',
      receiptHash: r.receipt?.receiptHash };
  });
  add(3, { ref: 'seller-1046-june', channel: 'Worker retry',
    recipient: 'GACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKG7N',
    amount: '410.00', asset: 'USDC' }, s => {
    const inp = input('seller-1046-june',
      'GACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKG7N',
      '410.00');
    s.attempt('api', inp);
    const r = s.attempt('worker-retry', { ...inp, amount: '820.00' });
    return { status: r.decision === 'CONFLICT' ? 'attention' : 'ready',
      receiptHash: r.receipt?.receiptHash };
  });
  add(4, { ref: 'seller-1047-june', channel: 'API',
    recipient: 'GADAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDANWXK',
    amount: '60.00', asset: 'XLM' }, s => {
    s.attempt('api', input('seller-1047-june',
      'GADAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDANWXK',
      '60.00', 'XLM'));
    s.loseResponse();
    const r = s.settleWithSimulatedEvidence();
    return { status: r.status === 'VERIFIED' ? 'verified' : 'unknown',
      receiptHash: r.entry.receiptHash };
  });
  return rows;
}

/**
 * "Attack the gate" (28 Dec 2026): five adversarial scenarios a
 * sceptical judge would try, each decided live by a fresh
 * production PraesidiumClient (in-memory store) — nothing here is
 * a hardcoded outcome table. Every row carries the engine's own
 * decision + reason code + receipt hash and whether it matched
 * the safe expectation. Honest scope: the race runs concurrent
 * attempts inside ONE browser process (the in-memory store's
 * coordination scope); multi-process/multi-host races are the
 * PostgreSQL demo (`npm run demo:postgres:channels`, CI), not
 * this panel. Payment is SIMULATION throughout; no money moves.
 */
export async function runAttackTheGate({ raceSize = 24 } = {}) {
  const base = Date.UTC(2026, 5, 30, 10, 0);
  const fresh = () => {
    const client = new PraesidiumClient(
      { store: new MemoryObligationStore() });
    let tick = base;
    return { client, nextMs: () => (tick += 1000) };
  };
  const row = (id, title, attack, expected, decision, detail,
    receipt = null) => ({ id, title, attack, expected, decision,
    detail, pass: decision === expected,
    receiptHash: receipt?.receiptHash ?? null,
    env: ENGINE_DEMO_LABEL });
  const rows = [];

  // 1. Race: many channels present the same obligation at once.
  {
    const { client, nextMs } = fresh();
    const results = await Promise.all(
      Array.from({ length: raceSize }, (_, i) =>
        Promise.resolve().then(() => client.evaluateAttempt(
          canonicalInput(), { channel: `racer-${i + 1}`,
            nowMs: nextMs() }))));
    const allows = results.filter(r => r.decision === 'ALLOW');
    const dupes = results.filter(r => r.decision === 'DUPLICATE');
    const chain = verifyDecisionChain(
      client.getAssuranceRecord(allows[0]?.intentId)?.receipts ?? []);
    rows.push(row('race',
      `Race: ${raceSize} channels at once`,
      `${raceSize} concurrent attempts for ${CANONICAL_PAYMENT.id} `
        + 'in one process',
      'ALLOW ×1',
      allows.length === 1 ? 'ALLOW ×1' : `ALLOW ×${allows.length}`,
      `${allows.length} ALLOW, ${dupes.length} DUPLICATE, `
        + `${chain.length}-receipt chain ${chain.ok ? 'verifies' : 'BROKEN'}. `
        + 'Multi-process race: PostgreSQL demo in CI, not this panel.',
      allows[0]?.receipt));
  }

  // 2. One stroop more under the same reference.
  {
    const { client, nextMs } = fresh();
    client.evaluateAttempt(canonicalInput(),
      { channel: 'api', nowMs: nextMs() });
    const r = client.evaluateAttempt(
      canonicalInput({ amount: '250.0000001' }),
      { channel: 'manual-resend', nowMs: nextMs() });
    rows.push(row('one-stroop',
      'One stroop more (250.0000001 USDC)',
      'Same reference, amount raised by the smallest unit',
      'CONFLICT', r.decision,
      `Changed fields: ${(r.conflictFields ?? []).join(', ')}. `
        + 'Stroop-exact identity — no rounding tolerance to hide in.',
      r.receipt));
  }

  // 3. Next month's obligation is a different obligation.
  {
    const { client, nextMs } = fresh();
    client.evaluateAttempt(canonicalInput(),
      { channel: 'api', nowMs: nextMs() });
    const r = client.evaluateAttempt(
      canonicalInput({ businessReference: 'seller-1048-july' }),
      { channel: 'api', nowMs: nextMs() });
    rows.push(row('next-month',
      'Next month, new reference (seller-1048-july)',
      'Same seller, same amount, new business reference',
      'ALLOW', r.decision,
      'A new obligation is not a duplicate — legitimate repeat '
        + 'payouts are never blocked by last month\'s claim.',
      r.receipt));
  }

  // 4. Another tenant, same reference string.
  {
    const { client, nextMs } = fresh();
    client.evaluateAttempt(canonicalInput(),
      { channel: 'api', nowMs: nextMs() });
    const r = client.evaluateAttempt(
      canonicalInput({ tenantId: 'other-marketplace' }),
      { channel: 'api', nowMs: nextMs() });
    rows.push(row('other-tenant',
      'Another tenant, same reference',
      'Identical reference + terms, different tenantId',
      'ALLOW', r.decision,
      'Identity is tenant + obligation: one operator\'s claim '
        + 'never blocks (or leaks into) another\'s.',
      r.receipt));
  }

  // 5. Cancel before submission, then resubmit the same identity.
  {
    const { client, nextMs } = fresh();
    const first = client.evaluateAttempt(canonicalInput(),
      { channel: 'api', nowMs: nextMs() });
    const cancel = client.cancelAttempt(first.intentId,
      { claimId: first.claimId, channel: 'api', nowMs: nextMs() });
    const r = client.evaluateAttempt(canonicalInput(),
      { channel: 'manual-resend', nowMs: nextMs() });
    rows.push(row('cancel-resubmit',
      'Cancel, then resubmit the same reference',
      'Claim holder cancels before submission; same identity returns',
      'CONFLICT', r.decision,
      `Cancel ${cancel.ok ? 'accepted' : 'REFUSED'} `
        + `(${cancel.reasonCode}); resubmission answered `
        + `${r.decision} (${r.reasonCode}) — a cancelled identity `
        + 'can never quietly pay; a new payment needs a new reference.',
      r.receipt));
  }

  return rows;
}
