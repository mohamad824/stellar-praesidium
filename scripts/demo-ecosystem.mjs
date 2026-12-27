#!/usr/bin/env node
// Ecosystem complementarity demo — Praesidium beside Stellar infra.
//
//   node scripts/demo-ecosystem.mjs       (offline, deterministic, --json ok)
//
// One marketplace payout obligation arrives through three channels.
// Each channel uses the REAL Stellar SDK to prepare a valid unsigned
// payment transaction (different sequence numbers, so each is a
// technically valid, distinct transaction — exactly why protocol
// replay protection alone cannot stop a second payment for the same
// business obligation). Praesidium checks the canonical business
// intent BEFORE signing: one ALLOW, duplicates refused, a changed
// amount is CONFLICT. Only the ALLOW claim's unsigned XDR is handed
// to the external signer boundary; Praesidium holds no keys, never
// signs, and never submits — signing and submission stay with the
// operator's wallet/SDP and Horizon/RPC, and are NOT performed here.
//
// HONEST LABELS: LOCAL SIMULATION + AUTOMATED TEST evidence. SDK
// transaction preparation is real (offline); the signer boundary is
// a recording stub that signs nothing; no transaction is submitted;
// the settlement hash/ledger are fixtures, not a real transaction.
// SDP is not run: SDP manages its own disbursement workflows and
// tracks its own tenant records (credited); Praesidium protects the
// same obligation across independent channels and recovery paths,
// alongside SDP where an integration boundary exists.
import * as S from '@stellar/stellar-sdk';
import { CrossChannelIntentGuard, MemoryIntentStore,
  verifyDecisionChain } from '../src/cross-channel-intent.mjs';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);
const HASH = 'e5'.repeat(32); // fixture hash, NOT a real transaction
const obligation = Object.freeze({
  tenantId: 'marketplace-1', obligationId: 'seller-1048-june-payout',
  sender: enc(41), destination: enc(42),
  asset: `USDC:${enc(43)}`, amount: '250', network: 'testnet',
  memo: 'seller-1048-june',
});
const check = (c, m) => { if (!c) throw new Error(m); };

/** Existing application + Stellar SDK: prepare (never sign) a payment. */
function prepareWithSdk(seq, amount = '250') {
  const account = new S.Account(obligation.sender, String(seq));
  const tx = new S.TransactionBuilder(account, {
    fee: S.BASE_FEE, networkPassphrase: S.Networks.TESTNET,
  }).addOperation(S.Operation.payment({
    destination: obligation.destination,
    asset: new S.Asset('USDC', enc(43)), amount,
  })).addMemo(S.Memo.text(obligation.memo)).setTimeout(300).build();
  return tx; // unsigned: signatures array is empty
}

export async function runEcosystemDemo() {
  const steps = [];
  const guard = new CrossChannelIntentGuard(new MemoryIntentStore());
  // External signer boundary: records hand-offs, signs NOTHING.
  const signerHandOffs = [];
  const externalSigner = xdr => {
    signerHandOffs.push(xdr);
    return 'EXTERNAL_SIGNER_NOT_PERFORMED_IN_DEMO';
  };

  // Three channels each prepare a valid SDK transaction, then ask
  // Praesidium before any signing happens.
  const channels = [
    { channel: 'api', seq: 1001 },
    { channel: 'worker-retry', seq: 1002 },
    { channel: 'manual-retry', seq: 1003 },
  ];
  const prepared = channels.map(c => ({ ...c, tx: prepareWithSdk(c.seq) }));
  check(prepared.every(p => p.tx.signatures.length === 0),
    'SDK-prepared transactions must be unsigned');
  check(new Set(prepared.map(p => p.tx.hash().toString('hex'))).size === 3,
    'each channel transaction is distinct and technically valid');
  steps.push({ moment: 'SDK prepares three valid unsigned transactions',
    result: 'SDK_PREPARATION_REAL_UNSIGNED',
    detail: 'Real @stellar/stellar-sdk TransactionBuilder, three '
      + 'sequence numbers, three distinct valid transactions, zero '
      + 'signatures. A valid transaction does not prove the business '
      + 'obligation was not already paid.' });

  const decisions = prepared.map((p, i) => ({
    channel: p.channel,
    ...guard.evaluate(obligation, { channel: p.channel, nowMs: NOW + i }),
    xdr: p.tx.toXDR(),
  }));
  const allows = decisions.filter(d => d.decision === 'ALLOW');
  const dups = decisions.filter(d => d.decision === 'DUPLICATE');
  check(allows.length === 1 && dups.length === 2,
    'exactly one ALLOW across three channels');
  // Only the ALLOW claim reaches the external signer boundary.
  for (const d of decisions)
    if (d.decision === 'ALLOW') externalSigner(d.xdr);
  check(signerHandOffs.length === 1,
    'only the ALLOW unsigned XDR reaches the external signer');
  steps.push({ moment: 'Praesidium checks intent before signing',
    result: 'ONE_ALLOW_TWO_DUPLICATE',
    detail: 'Same canonical obligation from API, worker retry and '
      + 'manual retry: one ALLOW, two DUPLICATE refused before '
      + 'signing. Only the ALLOW unsigned XDR is handed to the '
      + 'external signer boundary, which signs nothing in this demo. '
      + 'Praesidium holds no keys, never signs, never submits.' });

  // Changed amount under the same obligation: CONFLICT.
  const conflictTx = prepareWithSdk(1004, '500');
  check(conflictTx.signatures.length === 0, 'conflict tx unsigned');
  const conflict = guard.evaluate({ ...obligation, amount: '500' },
    { channel: 'api', nowMs: NOW + 3 });
  check(conflict.decision === 'CONFLICT', 'changed amount is CONFLICT');
  steps.push({ moment: 'retry with changed amount',
    result: 'CONFLICT',
    detail: 'The SDK happily builds a valid 500 USDC transaction; '
      + 'Praesidium flags CONFLICT against the reserved 250 USDC '
      + 'obligation instead of letting it reach a signer.' });

  // External submission happens outside Praesidium; here only the
  // outcome states are recorded. Timeout -> UNKNOWN, retry forbidden.
  const winner = allows[0];
  check(guard.transition(winner.intentId, 'SUBMITTED',
    { claimId: winner.claimId, txHash: HASH, channel: 'api',
      nowMs: NOW + 4 }).ok, 'submission recorded, not performed');
  check(guard.transition(winner.intentId, 'UNKNOWN',
    { claimId: winner.claimId, channel: 'api', nowMs: NOW + 5 })
    .state === 'UNKNOWN', 'timeout -> UNKNOWN');
  check(guard.evaluate(obligation,
    { channel: 'manual-retry', nowMs: NOW + 6 }).decision === 'UNKNOWN',
    'UNKNOWN forbids blind retry');
  steps.push({ moment: 'external submission times out',
    result: 'UNKNOWN_HELD',
    detail: 'Submission belongs to the operator wallet/SDP via '
      + 'Horizon/RPC and is not performed here. The uncertain '
      + 'outcome is held UNKNOWN; no channel may blindly resend.' });

  // Settlement checked against ledger evidence bound to the intent
  // (fixture here; real testnet evidence is labelled separately).
  const recovered = guard.transition(winner.intentId, 'RECOVER',
    { channel: 'recovery-process', nowMs: NOW + 7,
      evidence: { found: true, complete: true, operationMatches: true,
        successful: true, hash: HASH, ledger: 7001048,
        sourcesAgree: true } });
  check(recovered.ok && recovered.state === 'SETTLED',
    'bound ledger evidence settles exactly once');
  const receipts = guard.receipts();
  check(verifyDecisionChain(receipts).ok, 'receipt chain verifies');
  steps.push({ moment: 'settlement verified from ledger evidence',
    result: 'SETTLED_EXACTLY_ONCE',
    detail: 'Horizon/RPC remain the ledger evidence source; '
      + 'Praesidium binds that evidence to the reserved intent and '
      + 'settles exactly once. Every decision receipt verifies.' });

  return {
    scenario: 'Praesidium beside SDK, wallet/signer, Horizon/RPC, SDP',
    label: 'LOCAL SIMULATION + AUTOMATED TEST (real SDK unsigned '
      + 'preparation offline; signer boundary signs nothing; nothing '
      + 'submitted; fixture hash/ledger; SDP not run)',
    responsibilities: {
      stellarSdk: 'transaction construction and serialization',
      horizonRpc: 'network access, submission interface, ledger data',
      sdp: 'disbursement orchestration, its own payout workflows',
      wallet: 'account/asset interaction, user authorization',
      signer: 'cryptographic signing and authorization',
      praesidium: 'payment-intent protection, cross-channel duplicate '
        + 'prevention, uncertain-outcome recovery, settlement assurance',
    },
    signerHandOffs: signerHandOffs.length,
    signedByPraesidium: 0, submittedByPraesidium: 0,
    steps, receipts: receipts.length,
    verdict: 'Praesidium complements Stellar infrastructure: SDK '
      + 'prepares, wallet/signer authorizes, Horizon/RPC submits and '
      + 'records, SDP disburses — Praesidium reserves the business '
      + 'obligation once across channels and proves the outcome.',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runEcosystemDemo();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
  } else {
    console.log(`ECOSYSTEM — ${r.scenario}`);
    console.log(r.label);
    for (const s of r.steps)
      console.log(`[${s.moment}] ${s.result}\n  ${s.detail}`);
    console.log(`VERDICT: ${r.verdict}`);
  }
}
