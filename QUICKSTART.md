# Quickstart — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: 1f938d2
timestamp: 2026-12-28T20:15:00+07:00
reproduction: npm ci && npm run demo:60 && npm test
result: synchronized to anchor 1f938d2; JS 822 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Never Lose Track of a Stellar Payout.** Payment assurance for
marketplace payout operators: PROTECT prevents duplicate execution of the same obligation through its gate,
RECOVER resolves uncertain outcomes without blind resubmission, VERIFY
proves settlement from Stellar ledger evidence. Non-custodial: no keys,
never signs, never submits.

**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.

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

**Full validation — prerequisites and side effects.**
`npm run validate` runs the demo, the JS suite, the **Rust kernel
suite (`cargo test`)**, and the evidence verifier, so it requires a
Rust toolchain (`rustc`/`cargo` on `PATH`) in addition to Node —
without cargo that step FAILs, it is not skipped. It also **writes
(overwrites) `validation-report.json` in the repository root** with
the run's commit, reviewer (`PRAESIDIUM_REVIEWER`) and per-step
results; publish that file pass or fail, and expect a dirty working
tree afterwards. Separately, `./verify.sh` (the independent-
validation package) **overwrites the four JSON files under
`independent-validation/reports/`** — that diff in your clone is
your result, not something to commit blindly. Neither command needs
a secret or an account.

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
kit says exactly what to record. One-page entry for all three paths
(minimal integration, ~1-minute shadow replay, one-command outside
reproduction): [examples/README.md](examples/README.md).

## 5. Integrate

**Install — honest status:** the package is **not published on npm yet**
(verified 28 Dec 2026: `npm view stellar-praesidium` → 404). Do not
`npm install stellar-praesidium` expecting this code. Install from git:

```bash
npm install git+https://github.com/mohamad824/stellar-praesidium.git#1f938d20ff73c1b83c3b55f9543155168990128e
```

The install is **pinned to commit `1f938d2`** — the exact code this
page describes. Do not install an unpinned moving branch for
anything beyond a look; review a newer commit, then move the pin
deliberately.

The golden path below is [`examples/quickstart.mjs`](examples/quickstart.mjs)
— run it in a clone with `npm run example` (offline, simulation
evidence labelled; output ALLOW → DUPLICATE → DUPLICATE → CONFLICT →
UNKNOWN → VERIFIED). In your project the import is the package name,
exactly as written:

```js
// Golden path — one payout obligation, protected end to end.
// Install (not on npm yet), pinned to the reviewed commit:
//   npm install git+https://github.com/mohamad824/stellar-praesidium.git#1f938d20ff73c1b83c3b55f9543155168990128e
// Then: node quickstart.mjs   (in a clone: npm run example)
// Offline simulation evidence; no keys, nothing signed/submitted.
// Every decision is checked: a wrong decision exits non-zero.
import { PraesidiumClient, verifyEvidencePassport } from 'stellar-praesidium';

const check = (label, actual, expected) => { console.log(label.padEnd(14), actual);
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`); };
// Memory store = single process; production passes a PostgreSQL
// store via PraesidiumClient.create({ store }). ALWAYS await:
// memory answers synchronously, PostgreSQL returns promises.
const client = new PraesidiumClient();
const obligation = { tenantId: 'my-marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june', // stable idempotency identity
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '' };

// 1. Register once: identity = tenant + businessReference.
const { obligation: made } = await client.createObligation(obligation);
// 2. PROTECT: the API attempt gets the one execution claim for this
// tenant + obligation in this store (same stable reference, via the gate).
const api = await client.authorizeAttempt(made.id, { channel: 'api' });
check('api', api.decision, 'ALLOW');
// >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
// >>> Praesidium holds no keys and never signs or submits.
// 3. Retries: DUPLICATE before second signing; changed amount: CONFLICT.
const attempt = (channel, amount) => client.evaluateAttempt(
  { ...obligation, amount: amount ?? obligation.amount }, { channel });
check('worker retry', (await attempt('worker-retry')).decision, 'DUPLICATE');
check('manual resend', (await attempt('manual-resend')).decision, 'DUPLICATE');
check('amount 500', (await attempt('manual-resend', '500')).decision, 'CONFLICT');
// 4. RECOVER: response lost → UNKNOWN held (unproven, not FAILED); retry refused.
await client.recordSubmission(made.id, { claimId: api.claimId,
  txHash: 'a1'.repeat(32), uncertain: true });
check('retry unknown', (await attempt('worker-retry')).decision, 'UNKNOWN');
// 5. VERIFY: evidence (simulated; production: verifySettlementOnLedger
//    vs Horizon) settles once; passport verifies offline.
const settled = await client.verifySettlement(made.id, { found: true, complete: true,
  operationMatches: true, hash: 'a1'.repeat(32), ledger: 1000001 /* simulated ledger, not a real Stellar ledger */, successful: true });
check('settlement', `${settled.status} ${settled.settlementAssurance}`,
  'VERIFIED RECEIPT_BOUND');
const passport = await client.exportPassport(made.id);
const integrity = 'integrity VERIFIED (authenticity AUTHENTICITY_UNVERIFIED)';
check('passport', verifyEvidencePassport(passport).ok ? integrity : 'INVALID', integrity);
console.log('PASS golden path: ALLOW → DUPLICATE → CONFLICT → UNKNOWN → VERIFIED');
```

**Always `await` client calls.** The memory/file stores answer
synchronously; the PostgreSQL store returns promises. Code that awaits
works unchanged on both, and the TypeScript declarations
(`types/praesidium.d.ts`) type the core facade accordingly
(`MaybePromise<...>`). Memory = one process, file = one host,
PostgreSQL = the shared claim across instances — coordination scope is
the only difference; decisions never differ.

### Production shape: PostgreSQL + strict mode

The memory store above is one process. Multi-instance deployments
share one PostgreSQL database: `pg` is **not** a Praesidium runtime
dependency (it is a devDependency here), so the operator installs
the driver (`npm install pg@^8.23.1`, the range this repo tests
against), owns the `Pool`, credentials and TLS, and passes the pool
to `PostgresObligationStore`. `PraesidiumClient.create({ store })`
initializes the schema before use; `store.init()` is idempotent if
you prefer to run it explicitly (e.g. in a migration step).

```bash
# Strict deployment mode (opt-in; the unconfigured default is the
# permissive single-operator mode, warned on every evaluation).
# Production/multi-operator deployments must set these explicitly:
export PRAESIDIUM_PRODUCTION=1
export PRAESIDIUM_DEPLOYMENT_MODE=strict
# Equivalent alternative: PRAESIDIUM_STRICT_DEFAULT=1 makes strict
# the default when no mode is named. Add
# PRAESIDIUM_REQUIRE_EXPLICIT_DEPLOYMENT_MODE=1 to fail closed when
# no mode is configured at all. Boolean env values accept only
# 1/true/0/false; anything else is malformed and fails closed.
export DATABASE_URL=postgres://praesidium:***@db.internal:5432/praesidium
```

```js
// postgres-integration.mjs — production-shaped wiring.
// `pg` is NOT a Praesidium runtime dependency: the operator installs
// and owns the driver, pool sizing, credentials and TLS.
import pg from 'pg';
import { PraesidiumClient, PostgresObligationStore,
  assertProductionDeployment } from 'stellar-praesidium';

// Fail closed at startup: with PRAESIDIUM_PRODUCTION=1 and
// PRAESIDIUM_DEPLOYMENT_MODE=strict (see env block below) this
// throws unless strict/multi-operator mode is really configured.
assertProductionDeployment();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, // operator-supplied
  max: 10,
});
try {
  const store = new PostgresObligationStore(pool);
  await store.init(); // idempotent schema creation (advisory-locked)
  // PraesidiumClient.create() also calls store.init() before use,
  // so the explicit init above is belt-and-braces, not required.
  const client = await PraesidiumClient.create({ store });

  const made = await client.createObligation({
    tenantId: 'my-marketplace', applicationId: 'payouts',
    businessReference: 'seller-1048-june', // stable idempotency identity
    payer: process.env.PAYER_ACCOUNT,       // G... (your sender)
    beneficiary: process.env.BENEFICIARY_ACCOUNT, // G... (recipient)
    asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '',
  });
  if (!made.ok) throw new Error(`obligation refused: ${made.code}`);
  const obligation = made.obligation;

  const attempt = await client.authorizeAttempt(obligation.id,
    { channel: 'api' });
  if (attempt.decision !== 'ALLOW') {
    // DUPLICATE / CONFLICT / UNKNOWN / HOLD: do NOT sign. UNKNOWN is
    // unproven, not FAILED — resolve from ledger evidence first.
    throw new Error(`gate refused: ${attempt.decision}`);
  }
  // >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
  // >>> Praesidium holds no keys and never signs or submits.
  // After submission (or a lost response), record the outcome:
  //   await client.recordSubmission(obligation.id,
  //     { claimId: attempt.claimId, txHash, uncertain: true });
  // then verify settlement from Horizon evidence before any retry.
} finally {
  await pool.end();
}
```

Every instance must point at the **same** database for the claim to
be shared; separate stores are outside the execution boundary.
Shared PostgreSQL is coordination, not proof of production HA —
failover/replication/backup remain operator-validated
([LIMITATIONS.md](LIMITATIONS.md)).

See [INTEGRATION.md](INTEGRATION.md) for where Praesidium sits beside
SDP, wallets, signers, and Horizon/RPC — and where it (Soroban anchoring and x402 are archived, not active integrations)
stops. Production/multi-operator deployment requires explicit strict
configuration and PostgreSQL; see [SECURITY.md](SECURITY.md).

> Binary name: the only CLI is `praesidium` (`bin/praesidium.mjs`).
> The historical `aegis` bin alias and its shims were removed
> 27 Dec 2026; `aegis-*` strings that remain are protocol/evidence
> identifiers from before the rename, kept so old evidence still
> verifies — not an active product identity.

**Reading path 3/7** · Previous: [2. Judge guide](docs/JUDGE-GUIDE.md) · Next: [4. Demo](DEMO.md) · Full path: [docs/INDEX.md](docs/INDEX.md). Reference and archive documents are not required reading.
