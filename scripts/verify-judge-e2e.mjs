#!/usr/bin/env node
// Read-only re-verification of the recorded judge testnet E2E
// evidence (docs/judge-testnet-e2e-evidence.json, operator-run
// 25 Dec 2026). Every recorded transaction hash is refetched from
// BOTH independent testnet Horizon operators named in the evidence
// (SDF + Tatum); the two views must agree on hash, ledger, and
// successful flag. Nothing is signed or submitted.
//
// Restored 28 Dec 2026: the script was removed in an earlier
// cleanup while DEMO.md / the evidence report kept telling judges
// to run it — a broken claim. Exit 0 = every hash dual-corroborated,
// 1 = a source disagrees with the record or the other source,
// 2 = UNVERIFIED (a source unreachable; proves nothing either way).
import { readFileSync } from 'node:fs';

const evidence = JSON.parse(readFileSync(
  new URL('../docs/judge-testnet-e2e-evidence.json', import.meta.url),
  'utf8'));
const sources = evidence.dualSources ?? [];
if (sources.length < 2) {
  console.error('UNVERIFIED: evidence names fewer than two sources');
  process.exit(2);
}
const hashes = new Set();
const walk = v => {
  if (!v || typeof v !== 'object') return;
  for (const [k, x] of Object.entries(v)) {
    if (/hash/i.test(k) && typeof x === 'string'
      && /^[0-9a-f]{64}$/.test(x)) hashes.add(x);
    walk(x);
  }
};
walk(evidence);
if (!hashes.size) {
  console.error('UNVERIFIED: no recorded hashes in evidence');
  process.exit(2);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fetchTx(baseUrl, hash, attempt = 0) {
  const res = await fetch(`${baseUrl}/transactions/${hash}`,
    { signal: AbortSignal.timeout(20000) });
  // Public Horizon rate-limits (429): pace and retry, never hammer.
  if (res.status === 429 && attempt < 3) {
    await sleep(3000 * (attempt + 1));
    return fetchTx(baseUrl, hash, attempt + 1);
  }
  if (res.status === 404) return { found: false };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const tx = await res.json();
  return { found: true, hash: tx.hash, ledger: tx.ledger,
    successful: tx.successful };
}

let corroborated = 0, mismatched = 0, unverified = 0;
for (const hash of hashes) {
  try {
    const views = [];
    for (const s of sources) {
      views.push({ name: s.name, ...(await fetchTx(s.baseUrl, hash)) });
      await sleep(400);
    }
    const agree = views.every(v => v.found && v.hash === hash
      && v.ledger === views[0].ledger
      && v.successful === views[0].successful);
    if (agree) {
      corroborated++;
      console.log(`OK ${hash.slice(0, 12)}… ledger `
        + `${views[0].ledger} successful=${views[0].successful} `
        + `(${views.map(v => v.name).join(' + ')})`);
    } else {
      mismatched++;
      console.log(`MISMATCH ${hash.slice(0, 12)}… `
        + JSON.stringify(views));
    }
  } catch (e) {
    unverified++;
    console.log(`UNVERIFIED ${hash.slice(0, 12)}… ${e.message}`);
  }
}
console.log(`Result: ${corroborated}/${hashes.size} hashes `
  + `dual-corroborated, ${mismatched} mismatch, `
  + `${unverified} unverified. Read-only; nothing signed/submitted.`);
process.exit(mismatched ? 1 : unverified ? 2 : 0);
