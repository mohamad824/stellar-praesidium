# Demo — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: 9badada
timestamp: 2026-12-25T20:40:00Z
reproduction: npm run demo:60 && node bin/praesidium.mjs demo && node scripts/docs-consistency.mjs
result: synchronized to anchor 9badada; JS 726 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Secure Every Payment. Recover Every Failure.**

Version 0.2.0 · Repo: https://github.com/mohamad824/stellar-praesidium ·
Demo: https://mohamad824.github.io/stellar-praesidium/
JS suite: 726 pass / 0 fail / 35 skipped (PostgreSQL suites run in CI).

Judge one-pager: [`docs/JUDGE-GUIDE.md`](docs/JUDGE-GUIDE.md).
Video held by Zul; everything below is runnable without it.

Browser: https://mohamad824.github.io/stellar-praesidium/ opens with
a 60-second PROTECT → RECOVER → VERIFY flow
(duplicate rejected in PROTECT, UNKNOWN held in RECOVER) — three pillars (validity checking is the first part of PROTECT), the same workflow stated in README, judge.html, and dashboard.html computed live by the production engine in the
page (simulation fixtures labelled), followed by P0/P1 cards, the
critical-path benchmark table (`node scripts/benchmark.mjs cpu --write`,
docs/BENCHMARKS.md, operator-run), the 12-scenario simulator, real
testnet evidence, and the verification portal.

## Judge sequence: 60–90 seconds, one obligation (start here)

One marketplace payout obligation, three channels, in order —
**ALLOW → DUPLICATE → CONFLICT → UNKNOWN → ledger proof → SETTLED**:

```sh
npm ci
npm run demo:channels          # SIMULATION: API ALLOW, worker-retry
                               # DUPLICATE, changed amount CONFLICT,
                               # response lost -> UNKNOWN held,
                               # ledger evidence -> SETTLED once.
                               # Memory store = single-process only.
npm run demo:postgres:channels # REAL POSTGRESQL (local/CI): independent
                               # API/worker/recovery processes, one
                               # shared DB, concurrent duplicate +
                               # conflict, atomic claim+receipt.
node scripts/demo-e2e-external.mjs      # REAL TESTNET (operator-run): unsigned
                               # SDK txs from an external process, only
                               # the ALLOW reaches the external signer,
                               # Horizon evidence (sender, destination,
                               # asset, exact-stroops amount, memo,
                               # ledger, operation) -> SETTLED once.
```

Labels are never mixed: SIMULATION ≠ PostgreSQL coordination ≠
REAL TESTNET; all are OPERATOR-RUN and NOT INDEPENDENTLY VALIDATED
(pilot 0, independent reviewer 0). Praesidium is non-custodial and
complements SDK/Horizon/SDP/wallet/signer — it holds no keys and
never signs or submits; only the external operator workflow does.

## Judge path: 4 stages, one run

```sh
npm ci
npm run demo:60   # exit 0 only if 4/4 PASS; --json available
```

One offline, deterministic run (`scripts/judge-path.mjs`, Node only —
no network, PostgreSQL, Rust, or keys) through the production
engines: (1) payment succeeds, (2) duplicate rejected, (3) UNKNOWN
investigated and resolved by ledger proof with zero reissues,
(4) missing-trustline failure repaired via unsigned repair plan and
staged repair verification. Evidence in this run is labelled
**local simulation** (fixtures; nothing signed/submitted/settled);
real testnet counterparts S1/S4+S10/S6+S7/S3 in
`docs/TESTNET-EVIDENCE-10.json` are referenced, not contacted.

## One transaction, end to end (checkable)

The dashboard guided scenario follows a single payout,
`seller-1048-june` (250.00 USDC, SIMULATION): PROTECT validity check (real StrKey
checksum, policy verdict) → PROTECT (same reference resubmitted is
blocked before signing; a typo'd address fails checksum) → RECOVER
(outcome UNKNOWN, investigated, never blindly resent) → VERIFY
(simulated ledger evidence shows exactly one arrival; the real,
checkable counterpart is the REAL TESTNET Horizon investigation on
the same page and the testnet hashes below).

Evidence classes, never mixed: SIMULATION = labelled local fixtures ·
CI = automated suites incl. PostgreSQL · REAL TESTNET = operator-run
hashes checkable on Horizon · PRODUCTION = none yet (pilot 0, no
production HA claimed). Market need, financial impact, and honest
usage results: `docs/MARKET-NEED-EVIDENCE.md`.

## Judge demo: 9 scenarios, < 3 minutes

```sh
npm ci
node demo/judge-demo.mjs            # live testnet anchor read-back (scenario 9)
node demo/judge-demo.mjs --offline  # no network; scenario 9 = UNVERIFIED
node demo/judge-demo.mjs --json     # machine-readable result
```

Scenarios run the production engines in `src/` (no Praesidium mocks) and
print PASS / UNVERIFIED / FAIL with per-scenario timing; exit 1 on any
FAIL. Scenarios 1–8 are offline with deterministic fixture evidence
(labelled simulated where account/ledger evidence is fixture data):
nothing is signed, submitted, or settled, and no payment is claimed.

1. **GO** — valid payment validated + reserved (GO is not a guarantee).
2. **WILL FAIL trustline** — destination has no trustline:
   `WILL_FAIL(DESTINATION_NO_TRUSTLINE)` + repair, before any signing.
3. **Duplicate blocked** — exact replay blocked; 120 concurrent
   attempts (20 mutated) → exactly 1 winner.
4. **XDR modified** — envelope swapped after validation → final gate
   **DO NOT SIGN**, no signing authorization; untouched XDR passes.
5. **UNKNOWN** — uncertain outcome held `WAIT_NO_RETRY`, never
   blind-retried or blind-reissued.
6. **Recovery ledger** — UNKNOWN resolves only via reservation-bound
   ledger proof; forged ledger evidence rejected.
7. **Receipt** — sealed receipt + evidence bundle verified
   (`UNKNOWN/not_proven`: binds the decision, claims no settlement).
8. **Tamper rejected** — forged receipt/bundle/proof/certificate
   INVALID; proof replay = REPLAY.
9. **Archived testnet anchor (secondary history, not a product surface)** — existing Soroban anchor read back live
   (RPC `get/count/has/submitter` + Horizon). Unreachable network or
   `--offline` reports **UNVERIFIED**, never PASS.

## Testnet anchor (real; verify read-only, do not redeploy)

- Contract `CACBB7KUJKL4H35I62ZIMQ6UGHADGXKEC7RNZSMH2EQ5RS4BHMQ77UGB`:
  https://stellar.expert/explorer/testnet/contract/CACBB7KUJKL4H35I62ZIMQ6UGHADGXKEC7RNZSMH2EQ5RS4BHMQ77UGB
- Anchor tx `721c6ec55f7e6d77474a21fdf866c130f1a785eaca3643b9947f51350f1b3c44`
  (ledger 6427279):
  https://stellar.expert/explorer/testnet/tx/721c6ec55f7e6d77474a21fdf866c130f1a785eaca3643b9947f51350f1b3c44
- Verify: `scripts/verify-testnet-anchor.sh` (exit 0 VERIFIED /
  1 MISMATCH / 2 UNVERIFIED; signs and submits nothing).
- Deployment vs invocation vs verification:
  [`docs/TESTNET-DEPLOYMENT.md`](docs/TESTNET-DEPLOYMENT.md).
  `scripts/deploy-testnet.sh` is a dry run by default; `--execute`
  deploys a *new* instance with a different contract ID.

## Judge testnet E2E + live dual-Horizon (real; verify read-only)

One testnet path — success -> duplicate rejected -> UNKNOWN
investigated -> recovery — settled only on dual-source (SDF +
Tatum) proof, operator-run, pilot 0:
[`docs/STELLAR-END-TO-END-REPORT.md`](docs/STELLAR-END-TO-END-REPORT.md).
Judge one-line refetch of every recorded hash from both sources:

```sh
node scripts/verify-judge-e2e.mjs   # exit 0 = 7/7 hashes dual-corroborated
node scripts/dual-horizon-live.mjs  # testnet SDF+Tatum, mainnet SDF+LOBSTR+Tatum
```


## Other demo surfaces

```sh
node bin/praesidium.mjs demo        # end-to-end simulated fixture walkthrough
npm test            # full test suite (incl. judge-demo tests)
node bin/praesidium.mjs verify docs/TESTNET-EVIDENCE-10.json
```

Real testnet evidence (10 scenarios, hash-chained; head is the anchored
hash): `docs/TESTNET-EVIDENCE-10.json`. Browser path and CLI
verification: `docs/JUDGE-GUIDE.md`.

Honest limits: pilot 0, independent reviewer 0, traction 0, no
security audit, not production-ready; testnet only; simulations
labelled, never presented as settlement. PostgreSQL evidence
includes operator-run physical two-VM chaos PASSes (latest run
51876357366, 26 Dec 2026; earlier verdict 16/16 run 51739053477;
chassis/AZ anti-affinity not guaranteed) and one-host chaos
48/48 (CI run 51877068480: gray blackhole, thundering herd,
same-node crash recovery), not a production multi-server
deployment; an automated failover controller with durable
PostgreSQL fencing authority is tested, but there is no real
multi-host orchestrator and production HA is not proven.
