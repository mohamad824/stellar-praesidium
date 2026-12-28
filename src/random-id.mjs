// Browser-safe random UUID (28 Dec 2026): the decision core runs
// identically in Node and the browser, so claim ids come from
// globalThis.crypto — never node:crypto. Fallback is
// getRandomValues formatted as a v4 UUID; with no WebCrypto at all
// this fails closed instead of minting a predictable claim id
// (a guessable claimId would let another channel advance a claim
// it does not hold).
export function randomUUID() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  if (c && typeof c.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; // version 4
    b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
    const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`
      + `-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('randomUUID: WebCrypto unavailable — refusing to '
    + 'mint a predictable claim id (fail-closed)');
}
