# Stellar Praesidium

## Never Lose Track of a Stellar Payout.

<!-- docs-consistency: v1
status: current
commit: f0c15af
timestamp: 2026-12-28T20:15:00+07:00
reproduction: npm ci && npm run demo:60 && npm test && node scripts/docs-consistency.mjs
result: synchronized to anchor f0c15af; JS 824 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Stellar Praesidium — Cross-Channel Payment Intent Protection** prevents the same business payment from being executed twice through its gate across different channels, helps operators safely investigate uncertain outcomes, and provides verifiable settlement evidence.

[Live demo](https://mohamad824.github.io/stellar-praesidium/) · [Judge guide](docs/JUDGE-GUIDE.md) · [Plain-language guide](https://mohamad824.github.io/stellar-praesidium/start.html)
Payment assurance infrastructure for marketplace payout operators. It prevents duplicate execution of the same payout obligation through its gate, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar. A non-custodial payment assurance layer that complements Stellar infrastructure, replacing none of it; not a payment processor, wallet, or custodian: no keys, never signs or submits.
 **Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.
## Judge path — 60 seconds

**Three steps, in order — everything else is a deeper check, not the judge path:** 1. **See the mechanism (offline):** `npm ci && npm run demo:60` — the one judge demo command, labelled SIMULATION, real decision code (API ALLOW, worker+manual DUPLICATE, changed amount CONFLICT, receipt chain verified, UNKNOWN held, settlement verified against bound fixture evidence), passes only at 4/4. No PostgreSQL, no Rust needed for this demo (Rust is the decision specification, not invoked by the demo), and it **contacts no network** — recorded testnet evidence is referenced, not contacted. (Separately, a live Horizon check that cannot reach Stellar records returns `HORIZON_UNAVAILABLE_STALE` — unverified, never a pass; that is not this offline demo.) 2. **Feel the value on your own data (±1 minute):** [Shadow replay](https://mohamad824.github.io/stellar-praesidium/dashboard.html#shadow-replay-wrap) — paste/open your payout-attempt CSV, guard replays locally in the tab, no integration/upload/storage, sealed report downloadable (operator-supplied data, not a pilot; pilot 0). 3. **Reproduce the evidence:** `RIVF_SEED=<your-own-seed> ./verify.sh` with your seed, publish pass or fail; plain `./verify.sh` only reproduces the author's seed and does not make you an independent reviewer (reviewer 0). Deeper checks: **Attack the gate** panel, `npm run example` (git install, see QUICKSTART), `npm run validate`.

## The problem

When a network timeout leaves a marketplace unsure whether a seller was paid, retrying can pay the seller twice, waiting strands them, and neither side can prove what settled. Built first for **marketplace payout operators using Stellar**; payroll, remittance, and batch teams face the same problem.

**Example — paying 500 sellers:** one payout times out, so nobody knows if that seller was paid. **Without Praesidium**, retrying creates a second, perfectly valid Stellar payment — the seller can be paid twice. **With Praesidium**, each payout presented through the gate with its stable reference is claimed once in the shared store, repeats through the gate are blocked before signing, and an unclear result is checked against Stellar's records instead of resent. Praesidium does not eliminate every payment failure: Stellar still settles payments, SDP and wallets still pay and sign, and the operator still approves.

## The solution — three benefits

The core innovation is **Cross-Channel Payment Intent Protection**: one business obligation gets at most one execution permission per tenant + obligation, whichever channel presents the same stable business reference through the gate against the same shared store — API, worker retry, recovery process, second instance, manual re-send. **ALLOW** once, **DUPLICATE** before signing, **CONFLICT** if amount/recipient/asset changed, **HOLD / UNKNOWN** when unprovable, a verifiable receipt per decision.

1. **PROTECT — Prevent duplicate payments.** Stops the same payment from being processed twice through the gate (same tenant, stable reference, same shared store).
2. **RECOVER — Recover uncertain payments.** Checks an uncertain payment before another attempt; never resends blindly.
3. **VERIFY — Verify payment settlement.** Evidence anyone can check, from Stellar ledger records.

The product is the three pillars — **PROTECT, RECOVER, VERIFY**. All other surfaces are **deprecated/archived outside the product** — see [docs/archive/REMOVAL-REPORT.md](docs/archive/REMOVAL-REPORT.md) and [docs/archive/RETAINED-CORE.md](docs/archive/RETAINED-CORE.md). Authoritative classification: [docs/INDEX.md](docs/INDEX.md).

## How it works
**PROTECT → RECOVER → VERIFY** — three pillars. Checking a payment is valid is the first part of PROTECT, not a separate pillar.

- **PROTECT** — check the payment is valid and safe, reserve it once; repeats are blocked before signing.
- **RECOVER** — investigate an unclear outcome from Stellar records; never resend blindly.
- **VERIFY** — prove the outcome with ledger evidence anyone can check. **Batch payouts, same pillars:** safety gate READY/BLOCKED/REVIEW (PROTECT), evidence timeline + exception queue (RECOVER), exact stroop reconciliation (duplicate excess detected from full ledger attributes, no internal obligation id needed on the ledger transaction) + JSON/CSV audit export with CSV bound by deterministic regeneration (VERIFY); the exception queue has a durable PostgreSQL form (`PostgresExceptionQueue`, tenant-scoped, restart-safe) beside the single-process in-memory one. Memo type+value (text/id/hash/return) is bound in canonical identity. Integration: `node scripts/batch-integration.mjs` (batch gate SIMULATION → PostgreSQL cross-channel claim → durable queue → recorded REAL TESTNET ledger 6483203 reconciliation → sealed audit export; labels inside the export). Unit/CI-tested, not independently validated.

![Praesidium dashboard guided demo: production engine deciding channel attempts in the browser, simulated payment labelled](docs/ux/engine-demo-1280.png)

## Quick start (5 steps)

1. Open the [live demo](https://mohamad824.github.io/stellar-praesidium/) — no installation.
2. Clone, then `npm ci`.
3. `npm run demo:60` — the 60-second judge path.
4. `npm run demo:channels` — the same payout via API, worker retry, and manual resend; exactly one gets execution permission (`demo:postgres:channels` for cross-instance; NOT RUN without a database, runs in CI).
5. `npm run validate` — full validation (demo, JS suite, Rust decision rules, evidence verifier). **Prerequisite:** a Rust toolchain (`rustc`/`cargo` on `PATH`) — the Rust step FAILs without it, it is not skipped. **Side effect:** it writes/overwrites `validation-report.json` in the repo root (commit, reviewer, per-step results; publish pass or fail). The outside-reviewer package `./verify.sh` likewise overwrites the four JSON reports under `independent-validation/reports/` — that diff is your result. See [QUICKSTART.md](QUICKSTART.md) §2.

**Architecture:** JavaScript runs what judges touch; Rust is the same decision rules written independently — a rulebook and a referee. They never call each other at runtime; identical fixtures go to both, and CI fails unless decisions and receipt hashes match byte-for-byte. Detail: [docs/TECHNICAL-REFERENCE.md](docs/TECHNICAL-REFERENCE.md).

## Proof and honest status

- **Tests (anchor `f0c15af`):** JS suite: 824 pass / 0 fail / 35 skipped locally (PostgreSQL-gated suites plus multihost/netns chaos gates; they run in CI where their environment exists, never counted as passed); Rust 65 pass / 0 fail. The anchor is the latest commit that changed product code or tests — later commits touch documentation/validation records only, so these counts describe the current code; `node scripts/docs-consistency.mjs` recomputes the anchor from git history and fails if this README cites an older one. Claim-by-claim: [docs/PROOF-MATRIX.md](docs/PROOF-MATRIX.md).
- **REAL TESTNET** (real Stellar test network, run by the operator, not a simulation): a 100-payment run and an SDP disbursement at ledger 6434451. SIMULATION proves no real payment settled; CI proves no adoption; PRODUCTION use: none yet.
- **Not yet validated:** pilot 0, independent reviewer 0, security audit 0, willingness-to-pay not measured. Not production-ready; shared PostgreSQL is not proof of production HA. Market evidence: [docs/MARKET-FIT.md](docs/MARKET-FIT.md).
- **Who can approve signing, in plain terms:** approval can be kept in memory (one program only), in a file (one computer), or in a shared database (several computers). The exact scopes: A. In-memory unsigned authorization is single-process only. B. File-backed signed authorization and the file burn registry are cross-process on one host/shared filesystem, not multi-host. C. PostgreSQL-backed signed authorization and the PostgreSQL burn registry are shared across hosts using the same PostgreSQL database; not proof of production HA.
- **Deployment, in plain terms:** the strict safety mode must be switched on deliberately — strict mode is opt-in, not automatic. The unconfigured default is permissive `single-operator` mode, for local/demo use, warned on every evaluation. A production setup must explicitly choose strict/multi-operator mode with PostgreSQL, or Praesidium refuses to run (fail closed).

## Plain-language glossary

| Term | Meaning |
|---|---|
| Idempotency | The same tenant + stable reference gets at most one execution permission through the gate and shared store; a new reference or an out-of-gate payment is outside that protection |
| UNKNOWN outcome | The result is unproven — not FAILED, and not safe to retry until ledger evidence resolves it |
| Ledger evidence | Proof from Stellar ledger records |
| Fail-closed | Refuses to continue when safety is unproven |
| Receipt | A tamper-evident record of each decision, anyone can re-check it |
| Signing | Approving a payment with a secret key — Praesidium never does this |

## One judge reading path — seven documents

The same path, in the same order, as [docs/INDEX.md](docs/INDEX.md). Nothing else is required reading to judge the product.

1. This README — what it is, the problem, the demo.
2. [Judge guide](docs/JUDGE-GUIDE.md) — the whole product in 60 seconds.
3. [Quickstart](QUICKSTART.md) — run it yourself.
4. [Demo](DEMO.md) — the one demo story.
5. [Market fit](docs/MARKET-FIT.md) — who needs it, honest status (pilot 0).
6. [Pilot kit](docs/PILOT-KIT.md) — the one pilot package.
7. [Operator](docs/OPERATOR.md) — operator journey and onboarding.

Evidence, security, and technical documents are reference, not extra reading; archive is historical evidence only. Classification of every active document: [docs/INDEX.md](docs/INDEX.md).

**Reference (not required reading):** [ARCHITECTURE.md](ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) · [INTEGRATION.md](INTEGRATION.md) · [docs/TECHNICAL-REFERENCE.md](docs/TECHNICAL-REFERENCE.md)

