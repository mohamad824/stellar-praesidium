// Ledger evidence validation for verified settlement (Fase 2, top5
// final hardening). A reservation settles ONLY from structured ledger
// evidence that binds, exactly: network, transaction hash, successful
// flag, positive ledger, operation index (bound or unambiguous),
// sender, destination, asset, amount to the stroop, and memo type+value.
// Forged, mismatched, ambiguous, partial, stale or expired evidence
// proves nothing and leaves the reservation untouched (fail-closed).
import { sha256Hex } from '../sha256.mjs';
import { canonicalJson } from '../chain.mjs';
import { normalizeMemo } from '../cross-channel-intent.mjs';

export const normalizeAssetLabel = a => (a === 'native' ? 'XLM' : a);
export const SETTLEMENT_NETWORKS = Object.freeze(['public', 'testnet']);
export const NETWORK_PASSPHRASES = Object.freeze({
  public: 'Public Global Stellar Network ; September 2015',
  testnet: 'Test SDF Network ; September 2015',
});
// Resolve a public network identifier to its name (public/testnet).
export const resolveNetworkName = identifier =>
  Object.entries(NETWORK_PASSPHRASES).find(([, v]) => v === identifier)?.[0] ?? null;
// Deprecated alias, kept for API compatibility; internal callers use
// resolveNetworkName.
export const networkFromPassphrase = resolveNetworkName;
export const DEFAULT_MAX_EVIDENCE_AGE_MS = 10 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;
// A ledger transaction that closed long before the reservation/claim
// existed cannot be the execution of that reservation: it is a
// pre-existing (replayed) payment with matching attributes. Ledger
// close timestamps and operator clocks can disagree by a little, so
// a bounded skew is allowed; anything older is refused fail-closed.
export const EVIDENCE_PREDATES_SKEW_MS = 5 * 60 * 1000;
export const HASH_RE = /^[0-9a-f]{64}$/;

export function parseStroops(value) {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(String(value ?? ''));
  return m ? BigInt(m[1]) * 10000000n + BigInt((m[2] || '').padEnd(7, '0') || '0') : null;
}
const opAsset = op => op.asset_type === 'native' ? 'XLM'
  : (op.asset_code && op.asset_issuer) ? `${op.asset_code}:${op.asset_issuer}`
  : (typeof op.asset === 'string' ? normalizeAssetLabel(op.asset) : null);

// Digest over the exact binding + evidence core. Stored with the
// settlement so any later swap of hash/ledger/index/network/amount
// is detectable against the record.
export function settlementEvidenceDigest(binding, core) {
  return sha256Hex('stellar-aegis/settlement-evidence/v1\n' + canonicalJson({ binding, core }));
}

/**
 * Normalize a memo as reported by ledger evidence. Horizon reports
 * hash/return memo values base64-encoded; canonical Praesidium form
 * is lowercase hex, so convert before comparing. Returns the
 * normalizeMemo result ({ ok, memoType, memo } | { ok:false }).
 */
export function ledgerMemo(evidence = {}) {
  const memoType = evidence.memoType ?? evidence.memo_type
    ?? (evidence.memo ? 'text' : 'none');
  let memo = evidence.memo ?? '';
  if ((memoType === 'hash' || memoType === 'return')
      && typeof memo === 'string' && !/^[0-9a-fA-F]{64}$/.test(memo)) {
    try {
      const bin = atob(memo);
      if (bin.length === 32)
        memo = [...bin].map(c => c.charCodeAt(0)
          .toString(16).padStart(2, '0')).join('');
    } catch { /* malformed base64: normalizeMemo rejects it below */ }
  }
  return normalizeMemo({ memo, memoType });
}
/** Exact memo type+value match between a payout and ledger evidence. */
export function memoMatches(payout = {}, evidence = {}) {
  const want = normalizeMemo(payout);
  const got = ledgerMemo(evidence);
  return want.ok && got.ok && want.memoType === got.memoType
    && want.memo === got.memo;
}

export const evidenceIdentity = core => `${core.network}:${core.hash}:${core.operationIndex}`;

// Validate evidence against a reservation record (its own payout +
// binding — never a caller-supplied payout). Returns
// {ok:true, core, digest} or {ok:false, outcome, detail}.
// Evidence shape: {network, hash, ledger, successful, sourceAccount,
// memo, memoType, createdAt, fetchedAtMs, operationsComplete,
// operations:[{type, source|source_account, to|destination,
// asset_type/asset_code/asset_issuer|asset, amount}], operationIndex?,
// expectedHash?}
export function validateLedgerEvidence(record, evidence, {
  nowMs = Date.now(), maxEvidenceAgeMs = DEFAULT_MAX_EVIDENCE_AGE_MS,
} = {}) {
  const reject = (outcome, detail) => ({ ok: false, outcome, detail });
  if (!record?.payout) return reject('unknown_reservation', 'No reservation record to settle.');
  if (!evidence || typeof evidence !== 'object')
    return reject('malformed_evidence', 'Ledger evidence object is required; a bare hash proves nothing.');
  const payout = record.payout, binding = record.binding ?? {};
  const hash = typeof evidence.hash === 'string' ? evidence.hash.toLowerCase() : '';
  if (!HASH_RE.test(hash)) return reject('malformed_hash', 'Evidence hash must be 64 hex characters.');
  if (evidence.expectedHash != null &&
      String(evidence.expectedHash).toLowerCase() !== hash)
    return reject('hash_mismatch', 'Evidence hash differs from the expected hash; forged/mismatched evidence rejected.');
  if (binding.transactionHash && binding.transactionHash.toLowerCase() !== hash)
    return reject('hash_mismatch', 'Evidence hash differs from the hash bound to this reservation.');
  if (!SETTLEMENT_NETWORKS.includes(evidence.network))
    return reject('unknown_network', 'Evidence network must be public or testnet.');
  if (binding.network && binding.network !== evidence.network)
    return reject('network_mismatch',
      `Evidence is from ${evidence.network} but this reservation is bound to ${binding.network}.`);
  if (evidence.successful !== true)
    return reject(evidence.successful === false ? 'failed_on_chain' : 'malformed_evidence',
      'Only a successful ledger transaction can settle a reservation.');
  if (!Number.isInteger(evidence.ledger) || evidence.ledger <= 0)
    return reject('malformed_evidence', 'Evidence ledger must be a positive integer.');
  // Freshness: evidence fetched long ago (or from the future) is stale
  // proof — re-fetch from Horizon instead of settling on old bytes.
  if (!Number.isFinite(evidence.fetchedAtMs))
    return reject('malformed_evidence', 'Evidence must carry fetchedAtMs (when it was read from the ledger).');
  if (evidence.fetchedAtMs > nowMs + CLOCK_SKEW_MS)
    return reject('expired_evidence', 'Evidence fetch timestamp is in the future; refusing.');
  if (nowMs - evidence.fetchedAtMs > maxEvidenceAgeMs)
    return reject('expired_evidence', 'Evidence is stale; re-fetch from Horizon before settling.');
  const anchorRaw = record.reservedAt ?? record.claimedAt
    ?? record.reservedAtMs ?? record.claimedAtMs ?? null;
  const anchorMs = anchorRaw == null ? null
    : typeof anchorRaw === 'number' ? anchorRaw : Date.parse(anchorRaw);
  if (anchorRaw != null && !Number.isFinite(anchorMs))
    return reject('malformed_reservation',
      'Reservation timestamp is unparsable; cannot prove the ledger transaction did not predate the reservation.');
  if (evidence.createdAt != null || anchorMs != null) {
    const createdMs = evidence.createdAt == null ? NaN
      : typeof evidence.createdAt === 'number' ? evidence.createdAt
      : Date.parse(evidence.createdAt);
    if (!Number.isFinite(createdMs) || createdMs > evidence.fetchedAtMs + CLOCK_SKEW_MS)
      return reject('malformed_evidence', 'Evidence createdAt is missing, unparsable or after the fetch time; a transaction of unknown age cannot settle a reservation.');
    if (anchorMs != null && createdMs < anchorMs - EVIDENCE_PREDATES_SKEW_MS)
      return reject('evidence_predates_reservation',
        'Ledger transaction closed before this reservation existed (beyond clock skew); a pre-existing payment cannot settle a later reservation.');
  }
  if (evidence.operationsComplete !== true || !Array.isArray(evidence.operations))
    return reject('partial_evidence',
      'Operation list is not proven complete; partial evidence never settles.');
  // Memo type AND value must match exactly: a hash/id/return memo
  // whose printed form resembles the text memo is a different memo,
  // and the same type carrying a different value is a mismatch.
  const wantMemo = normalizeMemo(payout);
  if (!wantMemo.ok || !memoMatches(payout, evidence))
    return reject('memo_mismatch', 'Evidence memo (or memo type) does not match the reservation memo.');
  const wantStroops = parseStroops(payout.amount);
  if (wantStroops === null || wantStroops <= 0n || !payout.sender || !payout.destination)
    return reject('malformed_reservation', 'Reservation payout is malformed; refusing to settle.');
  const unconditional = pred => pred === 'unconditional' ||
    (pred && typeof pred === 'object' &&
      (pred.type === 'claimPredicateUnconditional' ||
       (Object.keys(pred).length === 1 && pred.unconditional === true)));
  const matches = evidence.operations.map((op, index) => ({ op, index })).filter(({ op }) => {
    if (!op) return false;
    const effSource = op.from_muxed ?? op.source ?? op.source_account
      ?? evidence.sourceAccount;
    if (effSource !== payout.sender) return false;
    if (opAsset(op) !== normalizeAssetLabel(payout.asset)) return false;
    if (parseStroops(op.amount) !== wantStroops) return false;
    if (op.type === 'payment')
      return (op.to_muxed ?? op.to ?? op.destination) === payout.destination;
    // Claimable-balance parking settles only when the sole claimant
    // is the payout destination under an unconditional predicate.
    if (op.type === 'create_claimable_balance' && Array.isArray(op.claimants))
      return op.claimants.length === 1 &&
        (op.claimants[0].destination ?? op.claimants[0]._destination)
          === payout.destination &&
        unconditional(op.claimants[0].predicate ?? op.claimants[0]._predicate);
    return false;
  });
  const boundIndex = binding.operationIndex ?? null;
  const claimedIndex = evidence.operationIndex ?? null;
  if (boundIndex != null && claimedIndex != null && boundIndex !== claimedIndex)
    return reject('operation_index_mismatch',
      'Evidence operation index differs from the index bound to this reservation.');
  const index = boundIndex ?? claimedIndex;
  let chosen = null;
  if (index != null) {
    if (!Number.isInteger(index) || index < 0)
      return reject('malformed_evidence', 'Operation index must be a non-negative integer.');
    chosen = matches.find(m => m.index === index) ?? null;
    if (!chosen) return reject('no_matching_operation',
      'The bound operation does not match this reservation (sender/destination/asset/amount).');
  } else if (matches.length === 1) chosen = matches[0];
  else if (matches.length === 0) return reject('no_matching_operation',
    'No payment operation matches this reservation exactly.');
  else return reject('ambiguous',
    `${matches.length} operations match and no operation index is bound; ambiguous evidence proves nothing.`);
  const core = { network: evidence.network, hash, ledger: evidence.ledger,
    operationIndex: chosen.index, sender: payout.sender,
    destination: payout.destination, asset: normalizeAssetLabel(payout.asset),
    amountStroops: wantStroops.toString(), memo: wantMemo.memo,
    memoType: wantMemo.memoType,
    createdAt: evidence.createdAt ?? null, fetchedAtMs: evidence.fetchedAtMs };
  const digestBinding = { reservationId: record.reservationId,
    idempotencyKey: payout.idempotencyKey ?? null,
    planDigest: binding.planDigest ?? null,
    envelopeDigest: binding.envelopeDigest ?? null,
    receiptDigest: binding.receiptDigest ?? null };
  return { ok: true, core, digest: settlementEvidenceDigest(digestBinding, core) };
}
