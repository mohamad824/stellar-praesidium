# Stellar Praesidium

## Never Lose Track of a Stellar Payout.

<!-- docs-consistency: v1
status: current
commit: 438b415
timestamp: 2026-12-25T20:40:00Z
reproduction: npm ci && npm run judge:path && npm test && node scripts/docs-consistency.mjs
result: synchronized to anchor 438b415; JS 670 pass / 0 fail / 32 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Stellar Praesidium — Cross-Channel Payment Intent Protection** prevents the same business payment from being executed twice across different channels, helps operators safely investigate uncertain outcomes, and provides verifiable settlement evidence. Payment assurance infrastructure for marketplace payout operators. It prevents duplicate payouts, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar. It is not a payment processor, wallet, or custodian: it holds no keys and never signs or submits.

**Try it:** [Live demo](https://mohamad824.github.io/stellar-praesidium/) · [Judge guide (60 seconds)](docs/JUDGE-GUIDE.md) · [Plain-language guide](https://mohamad824.github.io/stellar-praesidium/start.html) · [Dashboard](https://mohamad824.github.io/stellar-praesidium/dashboard.html) (demo data labelled SIMULATION)

## Judge path — 60 seconds

One command, offline: `npm run demo:60` (alias `npm run judge:path`; `npm run judge` also works) — duplicate blocked, uncertain outcome held, settlement verified (SIMULATION, real engines; exit 0 only on 4/4 PASS). No PostgreSQL, no Rust, no installation beyond `npm ci` — the demo runs the JavaScript engines only; Rust is the authoritative decision specification, not invoked by the demo. If Horizon cannot be reached the run says `HORIZON_UNAVAILABLE_STALE` and treats the outcome as unverified — never as a pass.

## The problem

When a network timeout leaves a marketplace unsure whether a seller was paid, three things go wrong: the same seller can be **paid twice**, an **uncertain outcome** strands the seller if the operator waits, and the operator cannot **prove** to a seller or auditor what actually settled. Built first for **marketplace payout operators using Stellar**; payroll, remittance, and batch disbursement teams face the same three problems.

### One concrete scenario: paying 500 sellers

A marketplace is paying 500 sellers and one payout times out. **Without Praesidium**, an operator who retries before confirming the original can pay that seller twice — to Stellar the retry is a new valid transaction, SDP tracks only its own tenant record, and a wallet signs a duplicate as easily as the original. **With Praesidium**, the payout carries a unique intent, duplicate execution is blocked before signing, the uncertain outcome is investigated against Stellar records instead of resent, and settlement evidence is available for anyone to check. Praesidium does not eliminate every payment failure: Stellar still settles, SDP/wallets still run disbursement and signing, and the operator still approves.

## The solution — three benefits

The core innovation is **Cross-Channel Payment Intent Protection**: one business obligation gets exactly one execution claim, no matter which channel asks — API, worker retry, recovery process, second instance, or manual re-send (**ALLOW** once, **DUPLICATE** before signing, **CONFLICT** if amount/recipient/asset changed, **HOLD / UNKNOWN** when unprovable, a verifiable receipt per decision). Its three faces:

1. **PROTECT — Prevent duplicate payments.** Stops the same payment from being processed twice.
2. **RECOVER — Recover uncertain payments.** Checks an uncertain payment before allowing another attempt; never resends blindly.
3. **VERIFY — Verify payment settlement.** Provides evidence that a payment settled, from Stellar ledger records anyone can check.

Praesidium sits beside the Stellar SDK, Horizon/RPC, SDP, wallets, and signers. It replaces none of them.

## How it works

Workflow (four steps, three pillars): **VALIDATE → PROTECT → RECOVER → VERIFY** — VALIDATE is step 1 inside the PROTECT pillar, not a fourth pillar.

- **VALIDATE** (inside PROTECT) — check the recipient and payment are safe to process, then reserve the payout once; a repeat is blocked before signing.
- **RECOVER** — investigate an unclear outcome from Stellar records; never resend blindly.
- **VERIFY** — prove the final outcome with ledger evidence anyone can check.

![Praesidium dashboard with labelled simulation data](docs/ux/after-dashboard-1280.png)

*Dashboard screenshot from the real demo page; its payment data is labelled SIMULATION, not real transactions.*

## Quick start (5 steps)

1. Open the [live demo](https://mohamad824.github.io/stellar-praesidium/) — no installation.
2. Clone this repo and run `npm ci`.
3. Run `npm run demo:60` — offline, 4/4 PASS or exit nonzero.
4. Run `npm run demo:channels` — the innovation demo; independent processes, one PostgreSQL: `npm run demo:postgres:channels` (NOT RUN without a database, executed in CI).
5. Run `npm run proof` for canonical proof, `npm run validate:full` for full validation.

## Architecture in one paragraph

JavaScript runs the product judges touch (demo, API, dashboard, PostgreSQL, Horizon); Rust is the same decision rules written independently in a stricter language — a rulebook and a referee. They never call each other at runtime: identical fixtures are fed to both and CI fails unless every decision and receipt hash matches byte-for-byte. Detail: [docs/TECHNICAL-REFERENCE.md](docs/TECHNICAL-REFERENCE.md).

## Proof and honest status

- **Tests:** JS suite: 670 pass / 0 fail / 32 skipped (PostgreSQL suites run in CI); Rust 65 pass / 0 fail. Claim-by-claim evidence: [docs/PROOF-MATRIX.md](docs/PROOF-MATRIX.md).
- **Real testnet evidence** (operator-run, separate from simulation): 100-payment operator run, an SDP 7.2.0 disbursement at ledger 6434451, and an x402 settlement at ledger 6443840.
- **Not yet validated:** pilot operator 0, independent reviewer 0, security audit 0, willingness-to-pay not measured. This is not production-ready and shared PostgreSQL is not proof of production HA.
- **Evidence classes:** SIMULATION = labelled local fixtures, proves no real payment settled · CI = automated suites on every push, proves no adoption · REAL TESTNET = operator-run testnet transactions, hashes checkable on Horizon · PRODUCTION = nothing yet, pilot 0.
- **Market need** (SDP volume, duplicate-disbursement benchmark, mainnet failure scan, pilot 0, willingness-to-pay unmeasured): [docs/MARKET-NEED-EVIDENCE.md](docs/MARKET-NEED-EVIDENCE.md) and [docs/MARKET-FIT.md](docs/MARKET-FIT.md).

> **Canonical test count (26 Dec 2026, anchor `438b415`, `npm test` re-run): JS 670 pass / 0 fail / 32 skipped; Rust 65 pass / 0 fail.** Any other count anywhere in this repo is a dated historical checkpoint, labelled historical — not the current result.

**Signing authorization, in short:** A. In-memory unsigned authorization is single-process only. B. File-backed signed authorization and file burn are cross-process on one host/shared filesystem, not multi-host. C. PostgreSQL-backed signed authorization and PostgreSQL burn are shared across hosts using the same PostgreSQL database. This is not proof of production HA.

**Deployment, in short:** strict mode is opt-in, not automatic; the unconfigured default is permissive `single-operator` for local/demo use with a warning on every evaluation. A multi-operator or production deployment must configure strict/multi-operator explicitly and use PostgreSQL — those paths refuse file/memory registries and fail closed if PostgreSQL is unavailable.

## Plain-language glossary

| Term | Meaning |
|---|---|
| Idempotency | Preventing the same payment from being sent twice |
| UNKNOWN outcome | The payment result cannot yet be confirmed |
| Ledger-backed evidence | Proof based on Stellar ledger records |
| Fail-closed | The system refuses to continue when safety is unproven |

## Read only these five

1. [Judge guide (60 seconds)](docs/JUDGE-GUIDE.md) — the whole product.
2. [Quickstart](docs/QUICKSTART.md) — run it yourself.
3. [Proof matrix](docs/PROOF-MATRIX.md) — every claim, its evidence, its limits.
4. [Market fit](docs/MARKET-FIT.md) — who needs it, honest status (pilot 0).
5. [Documentation index](docs/INDEX.md) — technical reference and evidence archive.

Everything else — audits, dated reports, benchmarks, market notes — is archive/reference material. You do not need it to judge the product. ## Technical documentation

Engineers: [ARCHITECTURE.md](ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) · [INTEGRATION.md](INTEGRATION.md) · [docs/TECHNICAL-REFERENCE.md](docs/TECHNICAL-REFERENCE.md).
