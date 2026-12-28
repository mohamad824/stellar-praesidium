# Quickstart — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: 9ac6450
timestamp: 2026-12-28T15:25:00+07:00
reproduction: npm ci && npm run demo:60 && npm test
result: synchronized to anchor 9ac6450; JS 799 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Never Lose Track of a Stellar Payout.** Payment assurance for
marketplace payout operators: PROTECT prevents duplicate payouts,
RECOVER resolves uncertain outcomes without blind resubmission, VERIFY
proves settlement from Stellar ledger evidence. Non-custodial: no keys,
never signs, never submits.

## 1. See it work (60 seconds, offline)

```bash
npm ci
npm run demo:60
```

Duplicate blocked → uncertain outcome held → settlement verified.
Simulation is labelled SIMULATION; nothing here is a live transaction.

## 2. Run the test suite

```bash
npm test
node scripts/docs-consistency.mjs
```

PostgreSQL-gated tests skip without a database and run in CI; skipped
is never counted as passed. With Docker, one command runs them against
the same digest-pinned PostgreSQL CI uses — no manual install:

```bash
node scripts/pg-docker.mjs   # compose up --wait, PG suite (fail, never skip), teardown
```

Horizon investigation falls back to a second operator source when the
primary is down; if every source is down, previously fetched evidence is
labelled `UNVERIFIED_STALE_CACHE` — never a fresh pass.

## 3. Try the operator demo

- Live demo: https://mohamad824.github.io/stellar-praesidium/
- Plain-language guide: https://mohamad824.github.io/stellar-praesidium/start.html
- Dashboard (demo data labelled SIMULATION):
  https://mohamad824.github.io/stellar-praesidium/dashboard.html

## 4. Evaluate as an operator (self-service)

Replay your own payout attempts before/after the guard and get a
hash-sealed report you can check:

```bash
node scripts/pilot-dataset.mjs --csv docs/examples/pilot-dataset-sample.csv  # shadow replay CLI; same core API as dashboard panel
node scripts/judge-scorecard.mjs   # internal tooling: rubric claims checked live, offline
```

Follow [docs/PILOT-KIT.md](docs/PILOT-KIT.md) on testnet with your own
data. Pilot operators so far: 0 — your run would be the first, and the
kit says exactly what to record.

## 5. Integrate

**Install — honest status:** the package is **not published on npm yet**
(verified 28 Dec 2026: `npm view stellar-praesidium` → 404). Do not
`npm install stellar-praesidium` expecting this code. Install from git:

```bash
npm install git+https://github.com/mohamad824/stellar-praesidium.git
```

The golden path below is [`examples/quickstart.mjs`](examples/quickstart.mjs)
— run it in a clone with `npm run example` (offline, simulation
evidence labelled; output ALLOW → DUPLICATE → DUPLICATE → CONFLICT →
UNKNOWN → VERIFIED). In your project the import is the package name,
exactly as written:

```js
// Golden path — one payout obligation, protected end to end.
// Run: npm run example (offline; no keys, nothing signed/submitted).
// In your own project the import is the package name, exactly as here.
import { PraesidiumClient, verifyEvidencePassport }
  from 'stellar-praesidium';

// Memory store = single process; production passes a PostgreSQL
// store via PraesidiumClient.create({ store }). ALWAYS await:
// memory answers synchronously, PostgreSQL returns promises.
const client = new PraesidiumClient();
const obligation = { tenantId: 'my-marketplace',
  applicationId: 'payouts', businessReference: 'seller-1048-june',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '' };

// 1. Register once: identity = tenant + businessReference.
const { obligation: made } = await client.createObligation(obligation);
// 2. PROTECT: the API attempt gets the one execution claim.
const api = await client.authorizeAttempt(made.id, { channel: 'api' });
console.log('api          ', api.decision); // ALLOW
// >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
// >>> Praesidium holds no keys and never signs or submits.
// 3. Retries: DUPLICATE before second signing; changed amount: CONFLICT.
const attempt = (channel, amount) => client.evaluateAttempt(
  { ...obligation, amount: amount ?? obligation.amount }, { channel });
console.log('worker retry ', (await attempt('worker-retry')).decision);
console.log('manual resend', (await attempt('manual-resend')).decision);
console.log('amount 500   ', (await attempt('manual-resend', '500')).decision);
// 4. RECOVER: response lost → UNKNOWN held; retry refused.
await client.recordSubmission(made.id, { claimId: api.claimId,
  txHash: 'a1'.repeat(32), uncertain: true });
console.log('retry unknown', (await attempt('worker-retry')).decision);
// 5. VERIFY: evidence (simulated; production: verifySettlementOnLedger
//    vs Horizon) settles once; passport verifies offline.
const settled = await client.verifySettlement(made.id, { found: true,
  complete: true, operationMatches: true, hash: 'a1'.repeat(32),
  ledger: 6483203, successful: true });
console.log('settlement   ', settled.status, settled.settlementAssurance);
const passport = await client.exportPassport(made.id);
console.log('passport     ', verifyEvidencePassport(passport).ok
  ? 'integrity VERIFIED (authenticity AUTHENTICITY_UNVERIFIED)'
  : 'INVALID');
```

**Always `await` client calls.** The memory/file stores answer
synchronously; the PostgreSQL store returns promises. Code that awaits
works unchanged on both, and the TypeScript declarations
(`types/praesidium.d.ts`) type the core facade accordingly
(`MaybePromise<...>`). Memory = one process, file = one host,
PostgreSQL = the shared claim across instances — coordination scope is
the only difference; decisions never differ.

See [INTEGRATION.md](INTEGRATION.md) for where Praesidium sits beside
SDP, wallets, signers, and Horizon/RPC — and where it (Soroban anchoring and x402 are archived, not active integrations)
stops. Production/multi-operator deployment requires explicit strict
configuration and PostgreSQL; see [SECURITY.md](SECURITY.md).

> Binary name: the only CLI is `praesidium` (`bin/praesidium.mjs`).
> The historical `aegis` bin alias and its shims were removed
> 27 Dec 2026; `aegis-*` strings that remain are protocol/evidence
> identifiers from before the rename, kept so old evidence still
> verifies — not an active product identity.
