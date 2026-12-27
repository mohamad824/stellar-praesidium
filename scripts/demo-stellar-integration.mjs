#!/usr/bin/env node
// Stellar integration demo (master upgrade): Praesidium beside SDK,
// wallet/signer, Horizon/RPC and SDP — complementing, never replacing.
//
//   node scripts/demo-stellar-integration.mjs [--json]
//
// Marketplace payout -> obligation -> Praesidium protection -> real
// Stellar SDK unsigned transaction -> external signer boundary
// (records hand-off, signs nothing) -> submission outcome recorded
// (not performed) -> timeout UNKNOWN -> ledger-evidence recovery ->
// evidence passport verified standalone.
// LABEL: SIMULATION + AUTOMATED TEST. SDK preparation is real and
// offline; hash/ledger are fixtures; nothing is signed or submitted;
// SDP is not run (reference adapter only, no partnership claim).
import * as S from '@stellar/stellar-sdk';
import { PraesidiumClient, verifyEvidencePassport }
  from '../src/obligation.mjs';

const enc = b => S.StrKey.encodeEd25519PublicKey(Buffer.alloc(32, b));
const HASH = 'd'.repeat(64);
const check = (c, m) => { if (!c) throw new Error(m); };

export function runStellarIntegrationDemo() {
  const steps = [];
  const client = new PraesidiumClient();
  const { obligation } = client.createObligation({
    tenantId: 'marketplace-1', applicationId: 'payouts',
    businessReference: 'seller-1048-june', payer: enc(41),
    beneficiary: enc(42), asset: `USDC:${enc(43)}`, amount: '250',
    memo: 'seller-1048-june' });
  steps.push({ moment: 'Marketplace payout obligation created',
    result: 'OBLIGATION_REGISTERED' });

  const prepare = (seq, amount = '250') => new S.TransactionBuilder(
    new S.Account(enc(41), String(seq)),
    { fee: S.BASE_FEE, networkPassphrase: S.Networks.TESTNET })
    .addOperation(S.Operation.payment({ destination: enc(42),
      asset: new S.Asset('USDC', enc(43)), amount }))
    .addMemo(S.Memo.text('seller-1048-june')).setTimeout(300).build();
  const handOffs = [];
  let winnerClaim = null;
  const channels = ['api', 'worker-retry', 'manual-retry'];
  const decisions = channels.map((channel, i) => {
    // Every channel re-registers the same business obligation and
    // resolves to the SAME identity; channel is provenance only.
    const again = client.createObligation({
      tenantId: 'marketplace-1', applicationId: 'payouts',
      businessReference: 'seller-1048-june', payer: enc(41),
      beneficiary: enc(42), asset: `USDC:${enc(43)}`, amount: '250',
      memo: 'seller-1048-june' });
    check(again.obligation.id === obligation.id,
      'one obligation identity across channels');
    const tx = prepare(2001 + i);
    check(tx.signatures.length === 0, 'SDK tx must be unsigned');
    const r = client.authorizeAttempt(obligation.id, { channel });
    if (r.decision === 'ALLOW') {
      handOffs.push(tx.toXDR()); winnerClaim = r.claimId;
    }
    return r.decision;
  });
  check(decisions.join() === 'ALLOW,DUPLICATE,DUPLICATE',
    'one ALLOW across channels');
  check(handOffs.length === 1, 'only ALLOW reaches signer boundary');
  steps.push({ moment: 'Three channels, SDK prepares each time',
    result: 'ONE_ALLOW_TWO_DUPLICATE',
    detail: 'Only the ALLOW unsigned XDR is handed to the external '
      + 'signer boundary, which signs nothing in this demo.' });

  const conflictClient = client.createObligation({
    tenantId: 'marketplace-1', applicationId: 'payouts',
    businessReference: 'seller-1048-june', payer: enc(41),
    beneficiary: enc(42), asset: `USDC:${enc(43)}`, amount: '500' });
  check(conflictClient.code === 'OBLIGATION_CONFLICT',
    'changed amount conflicts');
  steps.push({ moment: 'Changed amount, same obligation',
    result: 'CONFLICT' });

  client.recordSubmission(obligation.id,
    { claimId: winnerClaim, txHash: HASH, uncertain: true });
  check(client.authorizeAttempt(obligation.id,
    { channel: 'manual-retry' }).decision === 'UNKNOWN',
  'UNKNOWN forbids blind retry');
  steps.push({ moment: 'Submission response lost (modelled)',
    result: 'UNKNOWN_HELD',
    detail: 'Response-loss model, not a network-fault test. '
      + 'Submission belongs to wallet/SDP via Horizon/RPC.' });

  const verified = client.verifySettlement(obligation.id, {
    found: true, complete: true, operationMatches: true,
    hash: HASH, ledger: 6465424, successful: true });
  check(verified.status === 'VERIFIED'
    && verified.settlementAssurance === 'RECEIPT_BOUND'
    && verified.settlementProven === false,
    'caller evidence receipt-bound, not ledger-proven');
  steps.push({ moment: 'Ledger evidence checked',
    result: 'RECEIPT_BOUND',
    detail: 'Caller-asserted fixture evidence bound to a receipt; '
      + 'Horizon not consulted in this simulation, so not '
      + 'LEDGER_VERIFIED.' });

  const passport = client.exportPassport(obligation.id);
  const pv = verifyEvidencePassport(passport);
  check(pv.ok && pv.receiptBound && !pv.settlementProven
    && pv.settlementAssurance === 'RECEIPT_BOUND',
    'passport receipt-bound offline, not ledger-proven');
  steps.push({ moment: 'Evidence passport exported + verified',
    result: 'PASSPORT_VERIFIED',
    detail: `integrity=${pv.integrity} authenticity=${pv.authenticity} `
      + `settlement=${pv.settlement}` });

  return { label: 'SIMULATION + AUTOMATED TEST (real SDK unsigned '
      + 'preparation; fixture hash/ledger; nothing signed/submitted; '
      + 'SDP not run)',
    responsibilities: {
      stellarSdk: 'transaction construction',
      walletSigner: 'signing authorization',
      horizonRpc: 'submission and ledger observation',
      sdp: 'disbursement workflow',
      praesidium: 'obligation protection, recovery, reconciliation, '
        + 'evidence' },
    decisions, signerHandOffs: handOffs.length,
    signedByPraesidium: 0, submittedByPraesidium: 0, steps };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = runStellarIntegrationDemo();
  if (process.argv.includes('--json'))
    console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`STELLAR INTEGRATION — ${r.label}`);
    for (const s of r.steps)
      console.log(`[${s.moment}] ${s.result}`
        + (s.detail ? `\n  ${s.detail}` : ''));
    console.log('Responsibilities:', JSON.stringify(r.responsibilities));
  }
}
