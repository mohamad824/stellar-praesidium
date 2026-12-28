// Engine 5 — Payout Reconciler. Design rules: matching is ONE-TO-ONE — each
// ledger payment / claimable / failed attempt is consumed by at most one
// expected row; identical rows beyond the evidence are duplicate, never
// settled. Sender is part of identity whenever both sides carry it (another
// sender's payment never settles our row), and matching runs in two phases —
// every exact-memo pair first, memo-mismatch only from leftovers — so row
// order cannot steal a payment (23 Dec 2026 reviews).
//
// Fail-closed evidence rules (28 Dec 2026 audit): only
// `successful === true` is settlement evidence and only
// `successful === false` is failure evidence — a string "false", a
// missing flag, or any other truthy/falsy value is UNKNOWN evidence
// that matches nothing. Amounts key on exact stroops (BigInt), never
// float: "abc" vs "xyz" and 1-stroop differences at large magnitudes
// must not collapse into a match. Rows with a malformed amount,
// destination, or asset get a unique unmatchable key.
import { amountStroops } from '../cross-channel-intent.mjs';

export function parseCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const cols = head.split(',').map(s => s.trim());
  return lines.filter(l => l.trim()).map(l => {
    const vals = l.split(',').map(s => s.trim());
    return Object.fromEntries(cols.map((c, i) => [c, vals[i] ?? '']));
  });
}
export function reconcile(expected, onchain, claimables = [], { scanWindow = null } = {}) {
  const rowsOk = v => Array.isArray(v)
    && v.every(r => r && typeof r === 'object' && !Array.isArray(r));
  if (!rowsOk(expected) || !rowsOk(onchain) || !rowsOk(claimables))
    throw new TypeError(
      'reconcile requires expected/onchain/claimables arrays of row objects');
  // Length-prefixed key over canonical values; malformed rows are
  // unmatchable (unique key per row object, cached so every lookup
  // for the same row agrees).
  const keyCache = new WeakMap();
  let invalidSeq = 0;
  const keyOf = r => {
    let k = keyCache.get(r);
    if (k !== undefined) return k;
    const stroops = amountStroops(r?.amount);
    const dest = typeof r?.destination === 'string'
      ? r.destination.trim() : '';
    const assetRaw = typeof r?.asset === 'string' ? r.asset.trim() : '';
    const asset = assetRaw === 'native' ? 'XLM' : assetRaw;
    k = (stroops === null || stroops <= 0n || !dest || !asset)
      ? `invalid:${++invalidSeq}`
      : [dest, asset, stroops.toString()]
        .map(s => `${s.length}:${s}`).join('|');
    keyCache.set(r, k);
    return k;
  };
  const key = (d, a, amt) => keyOf({ destination: d, asset: a, amount: amt });
  const senderOf = r => r?.sender ?? r?.source ?? r?.from ?? null;
  const senderCompat = (a, b) => !a || !b || a === b;
  const memoOf = r => r?.memo ?? '';
  const settledPool = new Map(), failedPool = new Map(), claimPool = new Map();
  const push = (pool, k, v) => { if (!pool.has(k)) pool.set(k, []); pool.get(k).push(v); };
  for (const p of onchain) {
    if (p.successful === true) push(settledPool, keyOf(p), p);
    else if (p.successful === false) push(failedPool, keyOf(p), p);
    // Any other flag shape is unproven evidence: it neither settles
    // nor fails a row (the row stays missing/unknown).
  }
  for (const c of claimables) push(claimPool, keyOf(c), c);
  // Sender-aware counts: a payment from another sender neither settles our
  // row nor counts as excess/duplicate evidence against it. Sender is only
  // compared when both sides carry it.
  const settledAll = onchain.filter(p => p.successful === true);
  // Per-key sender tallies keep compat counting O(1) per row at batch scale.
  const tally = list => { const m = new Map();
    for (const r of list) { const k = key(r.destination, r.asset, r.amount);
      const t = m.get(k) ?? { total: 0, noSender: 0, bySender: new Map() };
      t.total++; const snd = senderOf(r);
      if (snd) t.bySender.set(snd, (t.bySender.get(snd) || 0) + 1); else t.noSender++;
      m.set(k, t); }
    return m; };
  const settledTally = tally(settledAll), expectedTally = tally(expected);
  // Duplicate-evidence index: settled keys by memo (+ any-memo), sender-aware
  // via per-key sender sets. Keeps the missing-row check O(1) instead of
  // scanning every settled payment per row (5,000-row batch).
  const dupIndex = new Map();
  for (const p of settledAll) {
    const k = key(p.destination, p.asset, p.amount);
    if (!dupIndex.has(k)) dupIndex.set(k, { any: [], byMemo: new Map() });
    const idx = dupIndex.get(k), snd = senderOf(p);
    idx.any.push(snd);
    if (!idx.byMemo.has(memoOf(p))) idx.byMemo.set(memoOf(p), []);
    idx.byMemo.get(memoOf(p)).push(snd);
  }
  const compatCount = (t, e) => { if (!t) return 0; const snd = senderOf(e);
    return snd ? (t.bySender.get(snd) || 0) + t.noSender : t.total; };
  const compatSettledCount = e => compatCount(settledTally.get(key(e.destination, e.asset, e.amount)), e);
  const compatExpectedCount = e => compatCount(expectedTally.get(key(e.destination, e.asset, e.amount)), e);
  const nthCompat = []; { const prev = new Map();
    for (const e of expected) { const k = key(e.destination, e.asset, e.amount);
      const t = prev.get(k) ?? { total: 0, noSender: 0, bySender: new Map() };
      nthCompat.push(compatCount(t, e) + 1);
      t.total++; const snd = senderOf(e);
      if (snd) t.bySender.set(snd, (t.bySender.get(snd) || 0) + 1); else t.noSender++;
      prev.set(k, t); } }
  const rows = new Array(expected.length).fill(null);
  const take = (pool, e, pred) => {
    const arr = pool.get(key(e.destination, e.asset, e.amount)) || [];
    const idx = arr.findIndex(v => senderCompat(senderOf(v) ?? v.sponsor ?? null, senderOf(e)) && pred(v));
    return idx < 0 ? null : arr.splice(idx, 1)[0];
  };
  const settleRow = (i, match, memoBad) => {
    const e = expected[i];
    const excess = compatSettledCount(e) - compatExpectedCount(e);
    if (excess > 0 && nthCompat[i] === compatExpectedCount(e)) {
      const hashes = settledAll.filter(p => key(p.destination, p.asset, p.amount) === key(e.destination, e.asset, e.amount) &&
        senderCompat(senderOf(p), senderOf(e))).map(p => p.hash);
      rows[i] = { ...e, status: 'duplicate', hash: match.hash,
        detail: `${compatSettledCount(e)} successful on-chain payments match ${compatExpectedCount(e)} expected row(s) — ${excess} excess payment(s), possible double-pay; hashes: ${hashes.join(', ')}` };
      return;
    }
    rows[i] = { ...e, status: memoBad ? 'settled_memo_mismatch' : 'settled', hash: match.hash,
      detail: memoBad ? `Paid, but memo "${memoOf(match)}" != expected "${memoOf(e)}" — destination may not credit.`
        : 'Matched exactly one successful payment (consumed one-to-one).' };
  };
  // Phase 1: exact-memo matches for ALL rows first, so row order can never
  // let a memo-mismatch row steal another row's exact payment.
  expected.forEach((e, i) => {
    const match = take(settledPool, e, p => memoOf(p) === memoOf(e));
    if (match) settleRow(i, match, false);
  });
  // Phase 2: remaining rows may consume a leftover payment as memo mismatch
  // (or settled when no memo was expected and the payment merely carries one).
  expected.forEach((e, i) => {
    if (rows[i]) return;
    const match = take(settledPool, e, () => true);
    if (match) settleRow(i, match, !!memoOf(e) && memoOf(match) !== memoOf(e));
  });
  expected.forEach((e, i) => {
    if (rows[i]) return;
    const parked = take(claimPool, e, () => true);
    if (parked) { rows[i] = { ...e, status: 'stranded_claimable',
      detail: `Not paid directly; unclaimed claimable balance parked for recipient: ${parked.id}` }; return; }
    const failed = take(failedPool, e, () => true);
    if (failed) { rows[i] = { ...e, status: 'failed', hash: failed.hash,
      detail: `Failed attempt ${failed.hash}; run diagnose + plan on it.` }; return; }
    // Duplicate only when a consumed payment could have been THIS row's
    // (same memo, or no memo expected). If every settled payment carries a
    // different memo, this row is simply unpaid/unknown — missing, not dup.
    const dupIdx = dupIndex.get(key(e.destination, e.asset, e.amount));
    const dupSenders = dupIdx ? (memoOf(e) === '' ? dupIdx.any : (dupIdx.byMemo.get(memoOf(e)) || [])) : [];
    const dupEvidence = dupSenders.some(snd => senderCompat(snd, senderOf(e)));
    if (dupEvidence) {
      rows[i] = { ...e, status: 'duplicate',
        detail: `Identical expected row #${nthCompat[i]}: the ${compatSettledCount(e)} successful payment(s) for this destination/asset/amount were already consumed one-to-one by earlier identical row(s). No separate ledger payment exists for this row — duplicate entry or unpaid; operator must verify before any re-issue (Duplicate Guard will block an identical re-send).` };
      return;
    }
    rows[i] = { ...e, status: 'missing', unknown: true,
      detail: scanWindow ? `No record matches inside the scanned ledger window (${scanWindow}). Unknown outside it — not proven settled or failed; widen the scan before re-issuing.`
        : 'No successful, failed, or claimable record matches. Never attempted, or outside the scanned window — unknown, not proven settled or failed.' };
  });
  const summary = {};
  for (const r of rows) summary[r.status] = (summary[r.status] || 0) + 1;
  return { rows, summary, expectedCount: expected.length };
}
export function classifyClaimable(cb, now = new Date()) {
  const expired = cb.claimants.every(c => c.predicate?.abs_before && new Date(c.predicate.abs_before) < now);
  const ageDays = Math.floor((now - new Date(cb.last_modified_time)) / 86400000);
  return { id: cb.id, asset: cb.asset === 'native' ? 'XLM' : cb.asset, amount: cb.amount,
    sponsor: cb.sponsor, claimants: cb.claimants.map(c => c.destination),
    lastModified: cb.last_modified_time, ageDays,
    status: expired ? 'dead_expired_predicate' : ageDays >= 30 ? 'stranded_unclaimed_30d+' : 'awaiting_claim',
    detail: expired ? 'Every claimant predicate has expired; only a clawback-enabled issuer/sponsor path can recover.' :
      ageDays >= 30 ? `Unclaimed for ${ageDays} days; recipient likely never onboarded. Operator should nudge recipient or, if sponsor is also a claimant, reclaim.` :
      'Recently parked; awaiting recipient claim.',
    predicates: cb.claimants.map(c => JSON.stringify(c.predicate)) };
}
