#!/usr/bin/env node
// Why does a marketplace operator need Praesidium if they already use
// the Stellar SDK, Horizon, and SDP? One reproducible scenario, two
// arms, same payout, same timeout:
//
//   node scripts/why-praesidium.mjs        (offline, deterministic, --json ok)
//
// Scenario: a marketplace pays seller-1048 250 USDC (modelled here as
// 250 XLM to keep the fixture asset-free). The submission response
// times out. The operator does not know whether the seller was paid.
//
// ARM A — SDK + Horizon + SDP alone (modelled faithfully, labelled):
// the SDK happily builds a SECOND valid unsigned payment for the same
// payout (a retry through another channel/batch is a new transaction
// as far as the protocol is concerned), and Horizon can only answer
// by hash — with the hash lost in the timeout, the lookup is
// inconclusive. Nothing in that stack reserves the payout across
// channels or forbids the blind retry. NOTE: SDP tracks its own
// disbursements inside one tenant; this arm models the documented
// gap — retry outside that one record (second batch, wallet, or
// channel) after an uncertain outcome. SDP itself is not run here.
//
// ARM B — same stack + Praesidium (REAL production engines in src/):
// the payout is reserved once under its reference before signing;
// the duplicate retry is blocked before signing; the timeout becomes
// UNKNOWN with no reissue path; only ledger evidence bound to the
// reservation resolves it; a sealed receipt verifies and a tampered
// copy is rejected.
//
// HONEST LABELS: LOCAL SIMULATION. Horizon evidence is a deterministic
// fixture through the production fetchFn seam; fixture hashes are not
// real transactions. Nothing is signed, submitted, or settled on any
// network. Real testnet counterparts: docs/TESTNET-EVIDENCE-10.json,
// SDP 7.2.0 disbursement ledger 6434451, x402 settle ledger 6443840
// (operator-run, referenced — not contacted by this run).
import * as S from '@stellar/stellar-sdk';
import { DuplicateGuard, MemoryGuardStore } from '../src/engines/guard.mjs';
import { buildUnsigned } from '../src/engines/planner.mjs';
import { fetchHorizonSettlement, settleReservationFromLedger }
  from '../src/ledger-settlement.mjs';
import { RecoveryMachine } from '../src/recovery-machine.mjs';
import { sealReceipt, verifyReceipt } from '../src/evidence-receipt.mjs';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const F = Object.freeze({
  source: enc(41), destination: enc(42),
  networkPassphrase: S.Networks.TESTNET,
  nowMs: Date.UTC(2026, 11, 27, 0, 0, 0),
});
const HASH = 'd4'.repeat(32); // fixture hash, NOT a real transaction
const payout = Object.freeze({
  sender: F.source, destination: F.destination, asset: 'XLM',
  amount: '250', memo: 'seller-1048-june',
  idempotencyKey: 'seller-1048-june',
});
const check = (c, m) => { if (!c) throw new Error(m); };

function horizonFixture() {
  return async url => ({ ok: true, status: 200,
    json: async () => url.includes('/operations')
      ? { _embedded: { records: [{ type: 'payment', to: F.destination,
            from: F.source, source_account: F.source,
            asset_type: 'native', amount: '250.0000000' }] },
          _links: {} }
      : { hash: HASH, successful: true, ledger: 7001048,
          operation_count: 1, source_account: F.source,
          memo: payout.memo, memo_type: 'text',
          // Reservation is stamped at real run time, so the fixture
          // tx must close after it: created_at is dynamic (fetch
          // time), never the fixed 27 Dec scenario clock — a fixed
          // past created_at is evidence_predates_reservation.
          created_at: new Date(Date.now()).toISOString() } });
}

export async function runWhyScenario() {
  const steps = [];
  // ---- ARM A: SDK + Horizon + SDP alone (modelled, labelled) ----
  const xdr1 = buildUnsigned({ source: F.source, sequence: '101',
    memo: payout.memo, networkPassphrase: F.networkPassphrase,
    operations: [S.Operation.payment({ destination: F.destination,
      asset: S.Asset.native(), amount: payout.amount })] });
  // Timeout. Operator retries through another channel: the SDK builds
  // a second, perfectly valid payment for the same payout. The
  // protocol sees a new transaction; nothing reserves the payout.
  const xdr2 = buildUnsigned({ source: F.source, sequence: '102',
    memo: payout.memo, networkPassphrase: F.networkPassphrase,
    operations: [S.Operation.payment({ destination: F.destination,
      asset: S.Asset.native(), amount: payout.amount })] });
  check(xdr1 && xdr2 && xdr1 !== xdr2,
    'baseline: SDK must build both payments (that is the gap)');
  steps.push({ arm: 'A sdk+horizon+sdp', moment: 'timeout, then retry',
    result: 'SECOND_PAYMENT_BUILDABLE',
    detail: 'SDK builds a second valid unsigned payment for the same '
      + 'payout; no cross-channel reservation exists to stop it. '
      + 'Horizon answers only by hash, and the hash was lost in the '
      + 'timeout — inconclusive. Seller may be paid twice.' });

  // ---- ARM B: + Praesidium (real engines) ----
  const guard = new DuplicateGuard(new MemoryGuardStore());
  const first = guard.reserve(payout, 'why-scenario');
  check(first.reserved, 'first reservation must succeed');
  steps.push({ arm: 'B +praesidium', moment: 'before signing',
    result: 'RESERVED_ONCE',
    detail: `Payout reserved once under reference ${payout.idempotencyKey} `
      + 'before any signing (VALIDATE -> PROTECT).' });

  const dup = guard.reserve(payout, 'why-scenario-retry-channel');
  check(!dup.reserved && dup.blocked,
    'duplicate retry must be blocked before signing');
  steps.push({ arm: 'B +praesidium', moment: 'timeout, then retry',
    result: 'DUPLICATE_BLOCKED',
    detail: `Retry through another channel blocked: ${dup.detail}` });

  const machine = new RecoveryMachine(
    { id: 'why-scenario', payout, nowMs: F.nowMs });
  check(machine.transition('SUBMITTED', {}, F.nowMs).ok, 'submit');
  check(machine.transition('UNKNOWN', {}, F.nowMs).ok, 'unknown');
  check(machine.transition('REISSUE_PROPOSED', {}, F.nowMs).ok === false,
    'UNKNOWN must have no reissue path');
  const timedOut = await fetchHorizonSettlement(
    { reservationId: first.reservationId,
      payout: { ...payout, amount: '250.0000000' } },
    HASH, { network: 'testnet', nowMs: Date.now(),
      fetchFn: async () => { throw new Error('simulated timeout'); } });
  check(timedOut.settled === false && machine.state === 'UNKNOWN',
    'unavailable evidence must stay UNKNOWN, never PASS');
  steps.push({ arm: 'B +praesidium', moment: 'outcome uncertain',
    result: 'UNKNOWN_HELD',
    detail: 'Blind resend refused; Horizon unavailable proves nothing; '
      + 'state stays UNKNOWN (RECOVER).' });

  const settled = await settleReservationFromLedger(guard,
    { reservationId: first.reservationId }, HASH,
    { network: 'testnet', nowMs: Date.now(),
      fetchFn: horizonFixture() });
  check(settled.settled === true, 'bound ledger evidence must settle');
  check(machine.transition('CONFIRMED', { ledgerProven: true },
    F.nowMs).ok, 'ledger-proven confirm');
  check(machine.transition('SETTLEMENT_VERIFIED',
    { hash: HASH, operationIndex: settled.operationIndex },
    F.nowMs).ok, 'settlement verified');
  check(machine.reissueCount === 0, 'reissues must stay 0');

  const receipt = sealReceipt({ paymentId: payout.idempotencyKey,
    sender: F.source, destination: F.destination, asset: 'XLM',
    amount: '250', memo: payout.memo,
    idempotencyKey: payout.idempotencyKey,
    preflightVerdict: 'GO', finalGateResult: 'READY FOR HUMAN SIGNING',
    status: 'VERIFIED', transactionHash: HASH, operationIndex: 0,
    ledger: 7001048, ledgerVerificationResult: 'proven',
    recoveryActions: ['unknown-held', 'ledger-investigated'],
    reconciliationResult: 'matched',
    issuedAtMs: F.nowMs, evidenceFetchedAtMs: F.nowMs - 1000,
    evidenceFreshnessMs: 60000 });
  check(verifyReceipt(receipt, receipt.integrityDigest).ok === true,
    'sealed receipt must verify');
  check(verifyReceipt({ ...receipt, amount: '251' }).ok === false,
    'tampered receipt must be rejected');
  steps.push({ arm: 'B +praesidium', moment: 'investigate + prove',
    result: 'SETTLED_EXACTLY_ONCE',
    detail: 'Ledger evidence bound to the reservation resolves UNKNOWN; '
      + 'sealed receipt verifies, tampered copy rejected (VERIFY). '
      + 'Reissues: 0.' });

  return { scenario: 'seller-1048 250 payout, submission timeout',
    label: 'LOCAL SIMULATION (deterministic fixtures, offline; '
      + 'baseline arm modelled from documented SDK/Horizon/SDP '
      + 'capabilities, SDP itself not run; Praesidium arm runs real '
      + 'production engines; fixture hash is not a real transaction)',
    testnetReference: 'docs/TESTNET-EVIDENCE-10.json; SDP ledger '
      + '6434451; x402 ledger 6443840 (operator-run, not contacted)',
    steps, verdict: 'SDK sends, Horizon records, SDP disburses — none '
      + 'reserves the payout across channels or forbids the blind '
      + 'retry after a timeout. Praesidium adds exactly that '
      + 'assurance layer, without custody, keys, signing, or '
      + 'submission.' };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runWhyScenario();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log(`WHY PRAESIDIUM — ${r.scenario}`);
    console.log(r.label);
    for (const s of r.steps)
      console.log(`[${s.arm}] ${s.moment}: ${s.result}\n  ${s.detail}`);
    console.log(`VERDICT: ${r.verdict}`);
    console.log(`Real testnet counterparts: ${r.testnetReference}`);
  }
}
