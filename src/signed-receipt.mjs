// Issuer-signed receipts (Node-only): binds a sealed receipt digest
// to an issuer Ed25519 key via operator-auth (node:crypto). Kept out
// of evidence-receipt.mjs so the browser evidence graph
// (index/evidence/verify pages -> verifier -> evidence-receipt)
// stays free of Node-only imports and actually loads in a browser.
import { sealReceipt, verifyReceipt } from './evidence-receipt.mjs';
import { signOperatorPayload, verifyOperatorPayload } from './operator-auth.mjs';

// --- Issuer-signed receipts (final gap closure, 26 Dec 2026) -------
// A SHA-256 integrity digest alone is NOT authorship: anyone can edit
// a receipt and reseal it. signReceipt binds the canonical digest to
// an issuer Ed25519 key held outside the repo; verification requires
// the issuer public key pinned out-of-band and honours validity
// windows + revocation. Unsigned receipts remain integrity-only and
// verifySignedReceipt rejects them.
export const RECEIPT_SIGNATURE_DOMAIN = 'payment-receipt';
export function signReceipt(r, { issuerId, privateKey } = {}) {
  if (!issuerId) throw new TypeError('signReceipt requires issuerId');
  const sealed = sealReceipt(r);
  const payload = { kind: 'praesidium-signed-receipt', issuerId,
    integrityDigest: sealed.integrityDigest, paymentId: sealed.paymentId,
    status: sealed.status, issuedAtMs: sealed.issuedAtMs };
  return { ...sealed, issuerId,
    signature: signOperatorPayload(RECEIPT_SIGNATURE_DOMAIN, payload, privateKey) };
}
export function verifySignedReceipt(r, { trustedIssuers = null, nowMs = Date.now() } = {}) {
  if (!Number.isFinite(nowMs))
    return { ok: false, result: 'FAIL', detail: 'MALFORMED_CLOCK' };
  const base = verifyReceipt(r);
  if (!base.ok) return { ok: false, result: 'FAIL', detail: base.detail };
  if (!r.issuerId || !r.signature)
    return { ok: false, result: 'FAIL', detail: 'unsigned receipt: integrity digest only, not authorship' };
  const entry = trustedIssuers?.[r.issuerId];
  if (!entry) return { ok: false, result: 'INCONCLUSIVE', detail: 'issuer key not pinned out-of-band' };
  const pub = typeof entry === 'string' ? entry : entry.publicKeyHex;
  if (typeof entry === 'object') {
    if ([entry.revokedAtMs, entry.validFromMs, entry.validUntilMs]
        .some(v => v != null && !Number.isFinite(v)))
      return { ok: false, result: 'FAIL', detail: 'issuer key window malformed' };
    if (entry.revokedAtMs != null && nowMs >= entry.revokedAtMs)
      return { ok: false, result: 'FAIL', detail: 'issuer key revoked' };
    if (entry.validFromMs != null && r.issuedAtMs < entry.validFromMs)
      return { ok: false, result: 'FAIL', detail: 'receipt issued before key validity window' };
    if (entry.validUntilMs != null && r.issuedAtMs > entry.validUntilMs)
      return { ok: false, result: 'FAIL', detail: 'receipt issued after key validity window' };
  }
  const payload = { kind: 'praesidium-signed-receipt', issuerId: r.issuerId,
    integrityDigest: r.integrityDigest, paymentId: r.paymentId,
    status: r.status, issuedAtMs: r.issuedAtMs };
  const v = verifyOperatorPayload(RECEIPT_SIGNATURE_DOMAIN, payload, r.signature, pub);
  return v.ok ? { ok: true, result: 'PASS', detail: 'issuer signature verified against pinned key' }
    : { ok: false, result: 'FAIL', detail: v.reason };
}
