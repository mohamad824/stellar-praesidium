# Judge Guide — Stellar Praesidium (60 seconds)

<!-- docs-consistency: v1
status: current
commit: c0c508c
timestamp: 2026-12-26T08:32:00Z
reproduction: npm run judge:path
result: synchronized to anchor c0c508c; JS 668 pass / 0 fail / 32 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

## What is Stellar Praesidium? (15 seconds)

**Never Lose Track of a Stellar Payout.** Payment assurance infrastructure for marketplace payout operators. It prevents duplicate payouts, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar. It is
non-custodial: it holds no keys and never signs or submits.

## The core innovation (15 seconds)

**Cross-Channel Payment Intent Protection:** one business obligation,
exactly one execution claim, whichever channel asks — API, worker
retry, recovery process, second instance, or manual re-send. Stellar
sees each attempt as a new valid transaction; SDP tracks only its own
tenant record; a wallet signs a duplicate as easily as the original.
Praesidium recognises the same obligation across all of them: ALLOW
once, DUPLICATE before signing, CONFLICT if the payload changed, HOLD /
UNKNOWN when unprovable — every decision with a verifiable receipt.
PROTECT, RECOVER, and VERIFY are three faces of this one mechanism.

Why Rust and JavaScript? A rulebook and a referee: JavaScript runs the
product (demo, API, dashboard, PostgreSQL, Horizon); Rust is the same
decision rules written independently. They never call each other at
runtime — identical fixtures are fed to both and CI fails unless every
decision matches byte-for-byte.

Operator need, honestly bounded: no customers, pilot 0,
willingness-to-pay unmeasured. Checkable today: SDP bulk payouts
$4.2M year-to-date +50% QoQ (SDF Q3 2025, workflow exists and grows);
APQC median 1.5% duplicate/erroneous disbursements in conventional AP
(adjacent benchmark, not a Stellar rate); 94–205 payout-class failures
per 5,000-transaction Stellar mainnet window scanned 23–25 Dec 2026
(UNKNOWN frequency not measurable from failure counts). Sources and
non-claims: [MARKET-NEED-EVIDENCE.md](MARKET-NEED-EVIDENCE.md).

## What problem does it solve? (15 seconds)

A marketplace pays hundreds of sellers on Stellar. A payout can be
sent twice, a timeout can hide whether a seller was paid, and the
operator may be unable to prove what settled. Resending an uncertain
payment can pay twice; waiting strands the seller.

Concrete case: paying 500 sellers, one payout times out. Without
Praesidium a blind retry can pay twice; with it the unique intent blocks
duplicates, RECOVER reconciles the original, and VERIFY shows settlement
evidence. It does not eliminate every failure.

## How does it work? (15 seconds)

1. **PROTECT** — check the payment and reserve it once; a repeat is blocked.
2. **RECOVER** — investigate an uncertain outcome; never resend blindly.
3. **VERIFY** — prove the outcome with Stellar ledger evidence.

## What makes it different? (15 seconds)

Stellar settles transactions, SDP runs disbursement operations, and
wallets sign. Praesidium is the independent layer around them:
duplicate protection, safe recovery of uncertain outcomes, and
evidence anyone can check. It replaces none of them. See
[compare.html](../compare.html) for Praesidium vs SDP vs Horizon, or run
`npm run why:praesidium`: one payout, one timeout — without Praesidium a
second valid payment stays buildable; with it the duplicate is blocked,
UNKNOWN is held, and settlement is proven from bound ledger evidence. Innovation: `npm run demo:channels` — one business obligation through API, worker retry, and recovery process gets one ALLOW and two DUPLICATE refusals before signing; changed amount is CONFLICT; every decision carries a verifiable receipt ([INNOVATION-DIFFERENTIATION.md](INNOVATION-DIFFERENTIATION.md)). Independent instance processes sharing one PostgreSQL: `npm run demo:postgres:channels` (2/4/16 concurrent, restart, crash before/after commit; NOT RUN without a database, executed in CI; Rust–JS differential fixtures in [INNOVATION-HARDENING.md](INNOVATION-HARDENING.md)).

## How can I verify the demo?

- **Browser, no install:** open the
  [live demo](https://mohamad824.github.io/stellar-praesidium/) and run
  the 60-second flow, then the
  [dashboard](https://mohamad824.github.io/stellar-praesidium/dashboard.html)
  (demo data labelled SIMULATION).
- **Terminal:** `npm ci && npm run judge:path` — four offline stages,
  exit 0 only on 4/4 PASS. Then `npm run demo:60-7` for the full story
  and `./verify.sh` to check evidence yourself.
- **Plain language:** the
  [start guide](https://mohamad824.github.io/stellar-praesidium/start.html)
  explains every step without jargon.

## What is proven, simulated, and not yet validated?

| Category | What it covers |
|---|---|
| Proven (operator-run) | JS 668 pass / 0 fail / 32 skipped (PostgreSQL suites in CI), Rust 65 pass; real testnet runs: 100-payment operator run, SDP 7.2.0 disbursement at ledger 6434451, x402 settlement at ledger 6443840 |
| Simulated (labelled) | Dashboard demo data, the 500-payment scenario, the 60-second browser flow fixtures, fault-injection scenarios |
| Not yet validated | Pilot operator 0, independent reviewer 0, security audit 0, willingness-to-pay not measured, not production-ready, shared PostgreSQL is not proof of production HA |

Plain-language glossary: see the
[README](../README.md#plain-language-glossary). Full technical record:
[INDEX.md](INDEX.md), [../SECURITY.md](../SECURITY.md),
[../CLAIMS.md](../CLAIMS.md).
