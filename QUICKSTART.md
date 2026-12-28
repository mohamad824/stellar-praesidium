# Quickstart — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: a23e14a
timestamp: 2026-12-28T13:45:00+07:00
reproduction: npm ci && npm run demo:60 && npm test
result: synchronized to anchor a23e14a; JS 755 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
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
node scripts/pilot-dataset.mjs --csv docs/examples/pilot-dataset-sample.csv  # internal tooling, not product API
node scripts/judge-scorecard.mjs   # internal tooling: rubric claims checked live, offline
```

Follow [docs/PILOT-KIT.md](docs/PILOT-KIT.md) on testnet with your own
data. Pilot operators so far: 0 — your run would be the first, and the
kit says exactly what to record.

## 5. Integrate

```js
import { PraesidiumClient } from 'stellar-praesidium';
const client = new PraesidiumClient();
```

See [INTEGRATION.md](INTEGRATION.md) for where Praesidium sits beside
SDP, wallets, signers, and Horizon/RPC — and where it (Soroban anchoring and x402 are archived, not active integrations)
stops. Production/multi-operator deployment requires explicit strict
configuration and PostgreSQL; see [SECURITY.md](SECURITY.md).

> Binary name: the only CLI is `praesidium` (`bin/praesidium.mjs`).
> The historical `aegis` bin alias and its shims were removed
> 27 Dec 2026; `aegis-*` strings that remain are protocol/evidence
> identifiers from before the rename, kept so old evidence still
> verifies — not an active product identity.
