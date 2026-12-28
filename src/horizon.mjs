// Horizon access — read-only. SettleBack never holds keys and never submits.
import * as S from '@stellar/stellar-sdk';
export const NETWORK = S.Networks.PUBLIC;
export { HORIZON, HORIZON_TIMEOUT_MS, HORIZON_UNAVAILABLE_LABEL,
  fetchWithTimeout, fetchJsonWithTimeout, probeHorizon }
  from './horizon-fetch.mjs';
import { HORIZON, HORIZON_TIMEOUT_MS, HORIZON_UNAVAILABLE_LABEL,
  fetchWithTimeout, fetchJsonWithTimeout }
  from './horizon-fetch.mjs';
export async function fetchTx(hash, fetchFn = fetch, { timeoutMs = HORIZON_TIMEOUT_MS } = {}) {
  if (!/^[0-9a-fA-F]{64}$/.test(String(hash ?? '')))
    throw new Error('invalid transaction hash (expected 64 hex chars)');
  const { res: r, json } = await fetchJsonWithTimeout(fetchFn,
    `${HORIZON}/transactions/${hash}`, { timeoutMs });
  if (!r.ok) throw new Error(`Horizon ${r.status} for tx ${hash}`);
  return json;
}
export async function fetchAccount(account, fetchFn = fetch, { timeoutMs = HORIZON_TIMEOUT_MS } = {}) {
  try {
    const { res: r, json } = await fetchJsonWithTimeout(fetchFn,
      `${HORIZON}/accounts/${account}`, { timeoutMs });
    return r.ok ? json : null;
  } catch { return null; } // timeout/network: treated as not fetched, never as exists
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}
export async function sequencesFor(accounts, fetchFn = fetch, opts = {}) {
  const uniq = [...new Set(accounts)];
  const rows = await mapLimit(uniq, 10, a => fetchAccount(a, fetchFn, opts));
  const out = {};
  uniq.forEach((a, i) => { if (rows[i]) out[a] = rows[i].sequence; });
  return out;
}
// Account-state snapshot for the simulator, incl. trustline authorization.
export async function fetchAccountStates(accounts, fetchFn = fetch, opts = {}) {
  const out = {};
  const uniq = [...new Set(accounts)];
  const fetched = await mapLimit(uniq, 10, a => fetchAccount(a, fetchFn, opts));
  // Issuer AUTH_REQUIRED flags, fetched once per issuer in parallel, so the
  // simulator knows a brand-new trustline for such an asset is not
  // authorized until the issuer acts.
  const issuers = [...new Set(fetched.flatMap(j => (j?.balances || [])
    .filter(b => b.asset_type !== 'native').map(b => b.asset_issuer)))];
  const issuerRows = await mapLimit(issuers, 10, a => fetchAccount(a, fetchFn, opts));
  const issuerFlags = {};
  issuers.forEach((a, i) => { issuerFlags[a] = issuerRows[i]?.flags?.auth_required === true; });
  for (let idx = 0; idx < uniq.length; idx++) {
    const a = uniq[idx], j = fetched[idx];
    if (!j) { out[a] = { exists: false, xlm: 0, balances: {}, trustlines: {} }; continue; }
    const balances = {}, trustlines = {}, assetAuthRequired = {}; let xlm = 0;
    for (const b of j.balances) {
      if (b.asset_type === 'native') xlm = Number(b.balance);
      else { const k = `${b.asset_code}:${b.asset_issuer}`;
        balances[k] = Number(b.balance);
        trustlines[k] = { limit: Number(b.limit), balance: Number(b.balance), authorized: b.is_authorized !== false };
        assetAuthRequired[k] = issuerFlags[b.asset_issuer]; }
    }
    out[a] = { exists: true, xlm, balances, trustlines, assetAuthRequired, subentryCount: j.subentry_count, sequence: j.sequence };
  }
  return out;
}

// Account evidence for staged recovery verification. Distinguishes
// three states the older helpers collapsed: exists, definitively
// missing (Horizon 404) and UNKNOWN (timeout/network/other error).
// Unknown is never treated as exists or as missing — the Rust kernel
// fails closed on it. Balances carry trustline limit, authorization
// and issuer auth-required flags (null when unknown).
export async function fetchAccountEvidence(account, fetchFn = fetch, nowMs = Date.now(), { timeoutMs = HORIZON_TIMEOUT_MS } = {}) {
  let response;
  try {
    response = await fetchWithTimeout(fetchFn, `${HORIZON}/accounts/${account}`, { timeoutMs });
  } catch (e) {
    return { account, exists: null, sequence: null, ledger: null,
      fetchedAtMs: nowMs, balances: [], evidenceStatus: 'unavailable',
      label: HORIZON_UNAVAILABLE_LABEL, stale: true,
      outcome: e?.code === 'horizon_timeout' ? 'horizon_timeout' : 'horizon_unreachable',
      detail: `${HORIZON_UNAVAILABLE_LABEL}: account evidence unavailable; no data substituted, exists is UNKNOWN.` };
  }
  if (response.status === 404) {
    return { account, exists: false, sequence: null, ledger: null,
      fetchedAtMs: nowMs, balances: [], evidenceStatus: 'missing', stale: false };
  }
  if (!response.ok) {
    return { account, exists: null, sequence: null, ledger: null,
      fetchedAtMs: nowMs, balances: [], evidenceStatus: 'unavailable',
      label: HORIZON_UNAVAILABLE_LABEL, stale: true, outcome: 'horizon_error',
      detail: `${HORIZON_UNAVAILABLE_LABEL}: Horizon HTTP ${response.status}; no data substituted, exists is UNKNOWN.` };
  }
  let json;
  try {
    json = await Promise.race([response.json(),
      new Promise((_, reject) => setTimeout(() => {
        const e = new Error('Horizon body timed out');
        e.code = 'horizon_timeout'; reject(e);
      }, timeoutMs))]);
  } catch (e) {
    return { account, exists: null, sequence: null, ledger: null,
      fetchedAtMs: nowMs, balances: [], evidenceStatus: 'unavailable',
      label: HORIZON_UNAVAILABLE_LABEL, stale: true,
      outcome: e?.code === 'horizon_timeout'
        ? 'horizon_timeout' : 'malformed_evidence',
      detail: `${HORIZON_UNAVAILABLE_LABEL}: account evidence body unavailable; exists is UNKNOWN.` };
  }
  const issuerFlags = {};
  const issuers = [...new Set((json.balances || [])
    .filter(b => b.asset_type !== 'native').map(b => b.asset_issuer))];
  for (const issuer of issuers) {
    try {
      const { res: r, json: ij } = await fetchJsonWithTimeout(fetchFn,
        `${HORIZON}/accounts/${issuer}`, { timeoutMs });
      issuerFlags[issuer] = r.ok ? ij?.flags?.auth_required === true : null;
    } catch { issuerFlags[issuer] = null; }
  }
  const balances = (json.balances || []).map(b => b.asset_type === 'native'
    ? { asset: 'XLM', balance: b.balance, limit: null, authorized: true, authRequired: false }
    : { asset: `${b.asset_code}:${b.asset_issuer}`, balance: b.balance,
        limit: b.limit ?? null,
        authorized: typeof b.is_authorized === 'boolean' ? b.is_authorized : null,
        authRequired: issuerFlags[b.asset_issuer] ?? null });
  return { account, exists: true,
    sequence: json.sequence == null ? null : Number(json.sequence),
    ledger: json.last_modified_ledger ?? null,
    fetchedAtMs: nowMs, balances, evidenceStatus: 'fresh', stale: false };
}
