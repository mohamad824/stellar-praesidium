#!/usr/bin/env node
// The Same Payout Arrives Through Three Channels — innovation demo.
//
//   npm run demo:channels        (offline, deterministic, --json ok)
//
// One marketplace obligation: pay seller-1048 250 USDC for June.
// The same payout arrives three ways at once: the API, a worker
// retry, and a manual resend by an operator. All three present the
// SAME business obligation concurrently.
// Praesidium allows exactly one claim; the duplicates are refused
// before signing. A changed-amount retry is a CONFLICT, not a
// duplicate. The winner submits, the response times out (UNKNOWN),
// blind retry stays forbidden, and only ledger evidence bound to the
// intent resolves it. Every decision emits a hash-chained,
// proof-carrying receipt that verifies without trusting this script.
//
// HONEST LABELS: LOCAL SIMULATION. Real production engine
// (src/cross-channel-intent.mjs), deterministic fixtures, in-memory
// store (one process). Nothing is signed or submitted; the ledger
// evidence and hash are fixtures, not a real transaction. Baseline
// arm is modelled from documented SDK/Horizon/SDP capabilities (SDP
// itself is not run; SDP tracks its own tenant disbursements — the
// gap is the retry outside that one record). Cross-instance scope:
// file store = one host, PostgreSQL store = shared database (CI).
import * as S from '@stellar/stellar-sdk';
import { CrossChannelIntentGuard, MemoryIntentStore,
  verifyDecisionChain, verifyDecisionReceipt }
  from '../src/cross-channel-intent.mjs';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);
const HASH = 'c7'.repeat(32); // fixture hash, NOT a real transaction
const obligation = Object.freeze({
  tenantId: 'marketplace-1', obligationId: 'seller-1048-june-payout',
  sender: enc(41), destination: enc(42),
  asset: `USDC:${enc(43)}`, amount: '250', network: 'testnet',
  memo: 'seller-1048-june',
});
const check = (c, m) => { if (!c) throw new Error(m); };

export async function runThreeChannelDemo() {
  const steps = [];
  const guard = new CrossChannelIntentGuard(new MemoryIntentStore());

  // Three channels, same obligation, concurrently.
  const [a, b, c] = await Promise.all([
    Promise.resolve().then(() => guard.evaluate(obligation,
      { channel: 'api', nowMs: NOW })),
    Promise.resolve().then(() => guard.evaluate(
      { ...obligation, amount: '250.0000000' },
      { channel: 'worker-retry', nowMs: NOW + 1 })),
    Promise.resolve().then(() => guard.evaluate(obligation,
      { channel: 'manual-resend', nowMs: NOW + 2 })),
  ]);
  const allows = [a, b, c].filter(r => r.decision === 'ALLOW');
  const dups = [a, b, c].filter(r => r.decision === 'DUPLICATE');
  check(allows.length === 1 && dups.length === 2,
    'exactly one ALLOW and two DUPLICATE across three channels');
  const winner = allows[0];
  const channels = [
    { channel: 'api', label: 'API', decision: a.decision,
      reasonCode: a.reasonCode },
    { channel: 'worker-retry', label: 'Worker retry',
      decision: b.decision, reasonCode: b.reasonCode },
    { channel: 'manual-resend', label: 'Manual resend',
      decision: c.decision, reasonCode: c.reasonCode },
  ];
  check(channels.filter(x => x.decision === 'ALLOW').length === 1,
    'exactly one channel receives execution permission');
  steps.push({ moment: 'same payout, three channels at once',
    result: 'ONE_ALLOW_TWO_DUPLICATE',
    detail: 'One payout (seller-1048, 250 USDC) arrives via the '
      + 'API, a worker retry, and a manual resend at the same time. '
      + 'Exactly one channel receives execution permission; the '
      + 'other two are DUPLICATE, refused before any signature '
      + 'exists. Amount format ("250" vs "250.0000000") does not '
      + 'create a new identity.' });

  // Changed amount under the same obligation: CONFLICT, not duplicate.
  const conflict = guard.evaluate({ ...obligation, amount: '500' },
    { channel: 'manual-resend', nowMs: NOW + 3 });
  check(conflict.decision === 'CONFLICT'
    && conflict.conflictFields.includes('amountStroops'),
    'changed amount must be CONFLICT');
  steps.push({ moment: 'manual resend with amount changed to 500',
    result: 'CONFLICT',
    detail: 'Same obligation, different payload: CONFLICT '
      + '(amountStroops). Neither silently merged nor treated as a '
      + 'fresh payment — a human must resolve which payload is real.' });

  // Winner submits; response times out.
  const submitted = guard.transition(winner.intentId, 'SUBMITTED',
    { claimId: winner.claimId, txHash: HASH, channel: 'api',
      nowMs: NOW + 4 });
  check(submitted.ok, 'winner records submission');
  const unknown = guard.transition(winner.intentId, 'UNKNOWN',
    { claimId: winner.claimId, channel: 'api', nowMs: NOW + 5 });
  check(unknown.ok && unknown.state === 'UNKNOWN', 'timeout -> UNKNOWN');
  const retry = guard.evaluate(obligation,
    { channel: 'worker-retry', nowMs: NOW + 6 });
  check(retry.decision === 'UNKNOWN', 'retry during UNKNOWN forbidden');
  steps.push({ moment: 'submission times out',
    result: 'UNKNOWN_HELD',
    detail: 'Outcome uncertain: state UNKNOWN, and a fresh attempt '
      + 'through any channel gets UNKNOWN — retry forbidden until '
      + 'evidence resolves it. A timeout never implies failure.' });

  // One "not found" proves nothing.
  const weak = guard.transition(winner.intentId, 'RECOVER',
    { channel: 'recovery-process', nowMs: NOW + 7,
      evidence: { found: false, checks: 1 } });
  check(weak.state === 'UNKNOWN', 'single not-found stays UNKNOWN');
  steps.push({ moment: 'first ledger check: not found',
    result: 'STILL_UNKNOWN',
    detail: 'One not-found check proves nothing; the intent stays '
      + 'UNKNOWN instead of being declared failed and resent.' });

  // Ledger evidence bound to the intent resolves it exactly once.
  const recovered = guard.transition(winner.intentId, 'RECOVER',
    { channel: 'recovery-process', nowMs: NOW + 8,
      evidence: { found: true, complete: true, operationMatches: true,
        successful: true, hash: HASH, ledger: 7001048,
        sourcesAgree: true } });
  check(recovered.ok && recovered.state === 'SETTLED',
    'bound ledger evidence settles');
  const after = guard.evaluate(obligation,
    { channel: 'api', nowMs: NOW + 9 });
  check(after.decision === 'DUPLICATE'
    && after.reasonCode === 'ALREADY_SETTLED',
    'settled obligation can never be claimed again');
  steps.push({ moment: 'ledger evidence investigated',
    result: 'SETTLED_EXACTLY_ONCE',
    detail: 'Complete ledger evidence bound to this intent '
      + '(hash + ledger + operation match) resolves UNKNOWN to '
      + 'SETTLED. Any later attempt is DUPLICATE/ALREADY_SETTLED.' });

  // Every decision is proof-carrying and chain-verifiable.
  const receipts = guard.receipts();
  const chain = verifyDecisionChain(receipts);
  check(chain.ok, 'decision receipt chain must verify');
  const tampered = { ...receipts[1], decision: 'ALLOW' };
  check(verifyDecisionReceipt(tampered).ok === false,
    'tampered decision receipt must be rejected');
  steps.push({ moment: 'verify every decision',
    result: 'RECEIPTS_VERIFIED',
    detail: `${receipts.length} hash-chained decision receipts `
      + '(intent id, canonical payload hash, decision, reason, '
      + 'evidence refs, ledger ref, prev/current hash) verify '
      + 'without trusting this UI; a tampered copy is rejected.' });

  return {
    scenario: 'The Same Payout Arrives Through Three Channels',
    label: 'LOCAL SIMULATION (real engine, deterministic fixtures, '
      + 'in-memory store = one process; nothing signed or submitted; '
      + 'fixture hash/ledger are not a real transaction; baseline '
      + 'modelled from documented SDK/Horizon/SDP capabilities, SDP '
      + 'not run)',
    withoutPraesidium: 'Each channel retry is a new, valid '
      + 'transaction to the protocol; Horizon answers only by hash; '
      + 'SDP tracking does not follow the payout outside its tenant. '
      + 'The seller can be paid two or three times.',
    withPraesidium: 'One business obligation = one execution claim '
      + 'across channels; duplicates refused before signing; changed '
      + 'payload = CONFLICT; UNKNOWN forbids blind retry; only bound '
      + 'ledger evidence settles; every decision is proof-carrying.',
    channels, executionPermissions: allows.length,
    steps, receipts: receipts.length, chainHead: chain.head,
    verdict: 'PROTECT one claim across channels · RECOVER UNKNOWN '
      + 'from evidence, never blind retry · VERIFY every decision '
      + 'from its receipt chain.',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runThreeChannelDemo();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log(`THREE CHANNELS — ${r.scenario}`);
    console.log(r.label);
    console.log(`Without Praesidium: ${r.withoutPraesidium}`);
    console.log('Same payout, three channels:');
    for (const ch of r.channels)
      console.log(`  ${ch.label.padEnd(14)} ${ch.decision}`
        + (ch.decision === 'ALLOW'
          ? '  <- only execution permission' : '  (blocked)'));
    console.log(`Execution permissions granted: `
      + `${r.executionPermissions} of ${r.channels.length}`);
    for (const s of r.steps)
      console.log(`[${s.moment}] ${s.result}\n  ${s.detail}`);
    console.log(`VERDICT: ${r.verdict}`);
  }
}
