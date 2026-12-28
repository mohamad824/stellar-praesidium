// Hash-chained evidence log (Praesidium Verify): canonical JSON, SHA-256 chain.
// Tamper / reorder / truncate / replay / missing-entry all detectable by a
// standalone verifier with no trust in the app. Genesis prev = 64 zeros.
import { sha256Hex as pureSha256Hex } from './sha256.mjs';
export const GENESIS_HASH = '0'.repeat(64);
// Strict canonical JSON for evidence hashing. JSON.stringify silently
// collides distinct values (NaN/Infinity -> null, Date -> {}, undefined
// fields dropped-or-literal), so two different receipts could share one
// hash input. Fail closed instead: only null, booleans, finite numbers,
// strings, arrays and plain objects canonicalize; anything else throws.
export function canonicalJson(value, seen = new Set()) {
  if (value === null || typeof value === 'boolean'
      || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value))
      throw new TypeError('canonicalJson: non-finite number cannot be evidence');
    return JSON.stringify(value === 0 ? 0 : value);
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError('canonicalJson: circular structure');
    seen.add(value);
    const out = '[' + value.map(v => canonicalJson(v, seen)).join(',') + ']';
    seen.delete(value);
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null)
      throw new TypeError('canonicalJson: only plain objects can be evidence');
    if (seen.has(value)) throw new TypeError('canonicalJson: circular structure');
    seen.add(value);
    const out = '{' + Object.keys(value).sort()
      .map(k => JSON.stringify(k) + ':' + canonicalJson(value[k], seen))
      .join(',') + '}';
    seen.delete(value);
    return out;
  }
  throw new TypeError(`canonicalJson: ${typeof value} cannot be evidence`);
}
export const sha256Hex = pureSha256Hex;
export function chainEntryHash(entry) {
  const { hash, ...rest } = entry;
  return sha256Hex('stellar-aegis/chain/v1\n' + canonicalJson(rest));
}
export function appendEntry(chain, { type, payload, atMs = Date.now(), expiresAtMs = null }) {
  if (!Number.isFinite(atMs))
    throw new TypeError('appendEntry requires a finite atMs (fail-closed)');
  if (expiresAtMs != null && !Number.isFinite(expiresAtMs))
    throw new TypeError('appendEntry expiresAtMs must be finite or null (fail-closed)');
  const prev = chain.length ? chain[chain.length - 1] : null;
  const entry = { index: chain.length, prevHash: prev ? prev.hash : GENESIS_HASH,
    type, payload, atMs, expiresAtMs };
  entry.hash = chainEntryHash(entry);
  return [...chain, entry];
}
export function verifyChain(chain, { nowMs = Date.now(), expectedHead = null, expectedLength = null } = {}) {
  const errors = [];
  if (!Number.isFinite(nowMs)) errors.push('malformed clock: finite nowMs required');
  if (expectedLength != null
      && (!Number.isSafeInteger(expectedLength) || expectedLength < 0))
    errors.push('malformed expectedLength');
  if (!Array.isArray(chain)) return { ok: false, errors: ['chain is not an array'] };
  const seen = new Set();
  chain.forEach((e, i) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) {
      errors.push(`entry ${i}: not an object (malformed)`);
      return;
    }
    if (e.index !== i) errors.push(`entry ${i}: index ${e.index} (missing/reordered)`);
    const prev = i === 0 ? null : chain[i - 1];
    const wantPrev = i === 0 ? GENESIS_HASH
      : (prev && typeof prev === 'object' ? prev.hash : undefined);
    if (e.prevHash !== wantPrev) errors.push(`entry ${i}: prevHash mismatch (fork/reorder/truncate)`);
    let recomputed = null;
    try { recomputed = chainEntryHash(e); } catch { /* malformed below */ }
    if (recomputed === null || e.hash !== recomputed)
      errors.push(`entry ${i}: hash mismatch (tampered or malformed)`);
    if (seen.has(e.hash)) errors.push(`entry ${i}: replayed hash`);
    seen.add(e.hash);
    if (e.expiresAtMs != null && !Number.isFinite(e.expiresAtMs))
      errors.push(`entry ${i}: expiresAtMs malformed`);
    else if (e.expiresAtMs != null && e.expiresAtMs < nowMs) errors.push(`entry ${i}: evidence expired`);
    if (!Number.isFinite(e.atMs)) errors.push(`entry ${i}: atMs malformed`);
    if (i > 0 && prev && typeof prev === 'object' && e.atMs < prev.atMs)
      errors.push(`entry ${i}: timestamp goes backwards`);
  });
  if (expectedLength != null && chain.length !== expectedLength)
    errors.push(`length ${chain.length} != expected ${expectedLength} (truncated/extended)`);
  const last = chain.length ? chain[chain.length - 1] : null;
  const head = last && typeof last === 'object' ? last.hash : GENESIS_HASH;
  if (expectedHead && head !== expectedHead) errors.push('head hash != expected published head');
  return { ok: errors.length === 0, errors, length: chain.length, head };
}
export function exportChain(chain) {
  return JSON.stringify({ format: 'stellar-aegis/chain/v1', exportedAtMs: Date.now(),
    length: chain.length, head: chain.length ? chain[chain.length - 1].hash : GENESIS_HASH, chain }, null, 2);
}
export function importAndVerifyChain(json, opts = {}) {
  let doc; try { doc = JSON.parse(json); } catch { return { ok: false, errors: ['invalid JSON'] }; }
  if (!doc || typeof doc !== 'object')
    return { ok: false, errors: ['chain document is not an object'] };
  const inner = doc.chain && !Array.isArray(doc.chain) ? doc.chain : doc;
  const chain = inner.chain || inner;
  if (Array.isArray(chain) && !chain.length)
    return { ok: false, errors: ['empty chain (missing evidence)'],
      length: 0, head: GENESIS_HASH, anchored: false,
      status: 'UNANCHORED' };
  // The head/length INSIDE the document are attacker-controlled:
  // truncating the chain and editing doc.head/doc.length to match
  // previously verified ok. Only an externally supplied
  // expectedHead anchors the import; the document's own head is
  // checked for internal consistency but never trusted as anchor.
  const externalHead = opts?.expectedHead ?? null;
  const v = verifyChain(chain, { expectedHead: externalHead,
    expectedLength: opts?.expectedLength ?? null, nowMs: opts?.nowMs });
  const docHead = inner.head ?? doc.head ?? null;
  const docLength = inner.length ?? doc.length ?? null;
  const errors = [...v.errors];
  if (docHead != null && docHead !== v.head)
    errors.push('document head != chain head (truncated/rewritten)');
  if (docLength != null && docLength !== v.length)
    errors.push('document length != chain length (truncated/extended)');
  const internalOk = errors.length === 0;
  if (!externalHead)
    return { ok: false, internalOk, anchored: false,
      status: 'UNANCHORED', length: v.length, head: v.head,
      errors: [...errors,
        'UNANCHORED: no external expectedHead supplied; internal consistency does not prove this chain was not truncated or rewritten'] };
  return { ...v, ok: internalOk, internalOk, anchored: true,
    status: internalOk ? 'ANCHORED' : 'INVALID', errors };
}
