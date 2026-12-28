#!/usr/bin/env node
// Operator-need comparative test A-F — SIMULATION, real Praesidium engine.
//
//   node scripts/operator-need-comparison.mjs        (--json ok)
//
// One business obligation (pay seller-1048 250 USDC) arrives via:
//   A original API request          D second instance, concurrent
//   B worker retry, new request ID  E manual resubmission after timeout
//   C recovery process              F same obligation, amount changed
// Three arms: (1) no guard — modelled: every attempt is a new valid
// transaction to the protocol; (2) standard per-request idempotency
// keys — modelled faithfully: same key+same payload replays safely,
// same key+different payload conflicts, but a NEW key (new request
// ID from another channel) is a new operation by design; (3)
// Praesidium CrossChannelIntentGuard — the real production engine.
// Fairness control: if an operator persists ONE obligation-derived
// idempotency key across every channel forever, arm 2 also blocks
// duplicates — that is precisely building this intent layer by hand.
// Nothing is signed or submitted; fixture hash/ledger are not real.
import * as S from '@stellar/stellar-sdk';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CrossChannelIntentGuard, MemoryIntentStore,
  verifyDecisionChain } from '../src/cross-channel-intent.mjs';
import { FileIntentStore } from '../src/file-intent-store.mjs';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);
const HASH = 'd4'.repeat(32); // fixture, NOT a real transaction
const obligation = Object.freeze({
  tenantId: 'marketplace-1', obligationId: 'seller-1048-june-payout',
  sender: enc(41), destination: enc(42),
  asset: `USDC:${enc(43)}`, amount: '250', network: 'testnet',
  memo: 'seller-1048-june',
});
const attempts = [
  ['A', 'api', 'req-a1', {}],
  ['B', 'worker-retry', 'req-b9', {}],
  ['C', 'recovery-process', 'req-c3', {}],
  ['D', 'second-instance', 'req-d7', {}],
  ['E', 'manual-resubmission', 'req-e2', {}],
  ['F', 'api', 'req-f5', { amount: '500' }],
];
const check = (c, m) => { if (!c) throw new Error(m); };

function modelledArm(kind) {
  const seen = new Map(); const rows = [];
  for (const [id, channel, requestId, change] of attempts) {
    const payload = JSON.stringify({ ...obligation, ...change });
    let decision;
    if (kind === 'no-guard') decision = 'ACCEPTED';
    else if (!seen.has(requestId)) { seen.set(requestId, payload); decision = 'ACCEPTED'; }
    else decision = seen.get(requestId) === payload ? 'REPLAYED_SAFE' : 'CONFLICT';
    rows.push({ id, channel, requestId, decision });
  }
  // Fairness control: same key reused is safe under standard idempotency.
  const control = kind === 'no-guard' ? 'ACCEPTED_AGAIN' : 'REPLAYED_SAFE';
  return { rows, controlSameKeyRetry: control,
    acceptedClaims: rows.filter(r => r.decision === 'ACCEPTED').length,
    duplicateAccepted: rows.slice(1).filter(r => r.decision === 'ACCEPTED' && r.id !== 'F').length,
    conflictDetected: rows.some(r => r.decision === 'CONFLICT') };
}


// Extra arrival paths G-J (27 Dec 2026): restart, concurrency burst,
// cancelled resubmission, tenant isolation. Same real engine.
export function runExtraPaths() {
  // G: restart — claim survives a new guard over the same file store.
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-need-'));
  let restartDecision;
  try {
    const file = join(dir, 'intents.json');
    const g1 = new CrossChannelIntentGuard(new FileIntentStore(file));
    check(g1.evaluate(obligation, { channel: 'api', nowMs: NOW })
      .decision === 'ALLOW', 'G first claim ALLOW');
    const g2 = new CrossChannelIntentGuard(new FileIntentStore(file));
    restartDecision = g2.evaluate(obligation,
      { channel: 'worker-retry', nowMs: NOW + 1 }).decision;
    check(restartDecision !== 'ALLOW', 'G restart must not re-ALLOW');
    check(g2.verifyChain().ok, 'G chain survives restart');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // H: 16 concurrent-style attempts in one process (PostgreSQL
  // cross-instance proof is demo:postgres:channels, not this).
  const gh = new CrossChannelIntentGuard(new MemoryIntentStore());
  const burst = Array.from({ length: 16 }, (_, i) =>
    gh.evaluate(obligation, { channel: `instance-${i % 4}`,
      nowMs: NOW + i }).decision);
  check(burst.filter(d => d === 'ALLOW').length === 1,
    'H exactly one ALLOW of 16');
  // I: cancelled obligation resubmitted -> CONFLICT, never ALLOW.
  const gi = new CrossChannelIntentGuard(new MemoryIntentStore());
  const claim = gi.evaluate(obligation, { channel: 'api', nowMs: NOW });
  gi.transition(claim.intentId, 'CANCEL',
    { claimId: claim.claimId, nowMs: NOW + 1 });
  const cancelled = gi.evaluate(obligation,
    { channel: 'manual-resubmission', nowMs: NOW + 2 }).decision;
  check(cancelled === 'CONFLICT', 'I cancelled resubmit CONFLICT');
  // J: same obligationId, different tenant = different obligation.
  const gj = new CrossChannelIntentGuard(new MemoryIntentStore());
  gj.evaluate(obligation, { channel: 'api', nowMs: NOW });
  const otherTenant = gj.evaluate(
    { ...obligation, tenantId: 'marketplace-2' },
    { channel: 'api', nowMs: NOW + 1 }).decision;
  check(otherTenant === 'ALLOW', 'J tenant isolation, no false duplicate');
  return { restartAfterClaim: restartDecision,
    burst16Allow: burst.filter(d => d === 'ALLOW').length,
    burst16Held: burst.filter(d => d !== 'ALLOW').length,
    cancelledResubmission: cancelled,
    otherTenantSameObligationId: otherTenant,
    scope: 'G single-host file store; H in-process burst; '
      + 'cross-instance PostgreSQL proof: npm run demo:postgres:channels' };
}

export function runOperatorNeedComparison() {
  const guard = new CrossChannelIntentGuard(new MemoryIntentStore());
  const rows = []; let winner = null;
  for (const [id, channel, requestId, change] of attempts) {
    const r = guard.evaluate({ ...obligation, ...change },
      { channel, nowMs: NOW + rows.length });
    rows.push({ id, channel, requestId, decision: r.decision,
      reasonCode: r.reasonCode ?? null });
    if (id === 'A') {
      winner = r;
      check(r.decision === 'ALLOW', 'A must ALLOW');
      guard.transition(r.intentId, 'SUBMITTED',
        { claimId: r.claimId, txHash: HASH, channel, nowMs: NOW + 10 });
      guard.transition(r.intentId, 'UNKNOWN',
        { claimId: r.claimId, channel, nowMs: NOW + 11 });
    }
  }
  check(rows.filter(r => r.decision === 'ALLOW').length === 1,
    'exactly one ALLOW across A-F');
  check(rows.find(r => r.id === 'F').decision === 'CONFLICT',
    'F changed amount must CONFLICT');
  check(rows.slice(1, 5).every(r => ['DUPLICATE', 'UNKNOWN', 'HOLD']
    .includes(r.decision)), 'B-E must never ALLOW during UNKNOWN');
  const recovered = guard.transition(winner.intentId, 'RECOVER', {
    channel: 'recovery-process', nowMs: NOW + 20,
    evidence: { found: true, complete: true, operationMatches: true,
      successful: true, hash: HASH, ledger: 7001048, sourcesAgree: true } });
  check(recovered.state === 'SETTLED', 'evidence settles exactly once');
  // False-duplicate control: next month is a different obligation.
  const next = guard.evaluate(
    { ...obligation, obligationId: 'seller-1048-july-payout' },
    { channel: 'api', nowMs: NOW + 21 });
  check(next.decision === 'ALLOW', 'new obligation must not false-duplicate');
  const chain = verifyDecisionChain(guard.receipts());
  check(chain.ok, 'receipt chain verifies');
  const praesidium = { rows, acceptedClaims: 1, duplicateAccepted: 0,
    conflictDetected: true, unknownHeld: true, settledExactlyOnce: true,
    falseAllow: 0, falseDuplicate: 0, receipts: guard.receipts().length,
    chainHead: chain.head };
  return {
    label: 'SIMULATION — real Praesidium engine, deterministic fixtures, '
      + 'in-memory store (one process); baseline arms modelled from '
      + 'documented protocol/idempotency semantics; SDP not run; '
      + 'nothing signed or submitted; no duplicate payment occurred',
    scenario: 'One seller obligation, six arrival paths (A-F)',
    arms: { noGuard: modelledArm('no-guard'),
      standardIdempotencyPerRequestKey: modelledArm('idempotency'),
      praesidium },
    extraPaths: runExtraPaths(),
    fairness: 'Standard idempotency with ONE obligation-derived key '
      + 'persisted across all channels would also block B-E; the gap '
      + 'tested is keys minted per request/channel, which is how '
      + 'retries with a different request ID behave by design.',
    verdict: 'Cross-channel duplicate risk is real in the modelled '
      + 'baseline (4 duplicate claims accepted); Praesidium accepted '
      + 'exactly 1, detected the conflict, held UNKNOWN, and settled '
      + 'once from evidence. Operator demand remains NOT VALIDATED: '
      + 'pilot 0, interviews 0, willingness-to-pay unmeasured.',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = runOperatorNeedComparison();
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`OPERATOR NEED A-F — ${r.scenario}\n${r.label}`);
    for (const [name, arm] of Object.entries(r.arms))
      console.log(`${name}: accepted=${arm.acceptedClaims} `
        + `duplicateAccepted=${arm.duplicateAccepted} `
        + `conflict=${arm.conflictDetected} rows=`
        + arm.rows.map(x => `${x.id}:${x.decision}`).join(' '));
    console.log(`Extra paths G-J: restart=${r.extraPaths.restartAfterClaim} burst16 ALLOW=${r.extraPaths.burst16Allow} held=${r.extraPaths.burst16Held} cancelled=${r.extraPaths.cancelledResubmission} otherTenant=${r.extraPaths.otherTenantSameObligationId}`);
    console.log(`Fairness: ${r.fairness}\nVERDICT: ${r.verdict}`);
  }
}
