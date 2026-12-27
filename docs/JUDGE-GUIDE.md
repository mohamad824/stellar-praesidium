# Judge Guide — Stellar Praesidium (60 seconds)

<!-- docs-consistency: v1
status: current
commit: 02d88aa
timestamp: 2026-12-26T08:32:00Z
reproduction: npm run judge:path
result: synchronized to anchor 02d88aa; JS 670 pass / 0 fail / 32 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**Never Lose Track of a Stellar Payout.** Payment assurance infrastructure for marketplace payout operators. It prevents duplicate payouts, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar. Non-custodial: it holds no keys and never signs or submits.

## What is Stellar Praesidium? (15 seconds)

The one-sentence answer is above. What follows is the whole product.

## What problem does it solve? (15 seconds)

A marketplace pays hundreds of sellers on Stellar. A payout can be sent twice, a timeout can hide whether a seller was paid, and the operator may be unable to prove what settled. Resending an uncertain payment can pay twice; waiting strands the seller. Concrete case: paying 500 sellers, one payout times out — without Praesidium a blind retry can pay twice; with it the duplicate is blocked, the original is reconciled, and settlement evidence is shown. It does not eliminate every failure.

## Who needs it?

Marketplace payout operators paying many sellers through Stellar — especially when the same payout can arrive via API, worker retry, recovery process, second instance, or manual re-send. Honestly bounded: no customers, pilot 0, willingness-to-pay unmeasured. Checkable today: SDP bulk payouts $4.2M year-to-date +50% QoQ (SDF Q3 2025 — the workflow exists and grows, not proof of pain); APQC median 1.5% duplicate/erroneous disbursements in conventional AP (adjacent benchmark, not a Stellar rate); 94–205 payout-class failures per 5,000-transaction Stellar mainnet window scanned 23–25 Dec 2026 (UNKNOWN frequency not measurable from failure counts). Sources and non-claims: [MARKET-FIT.md](MARKET-FIT.md), [MARKET-NEED-EVIDENCE.md](MARKET-NEED-EVIDENCE.md).

## How does it work? (15 seconds)

Workflow: **VALIDATE → PROTECT → RECOVER → VERIFY** (four steps, three pillars; VALIDATE is step 1 inside PROTECT, not a fourth pillar).

1. **PROTECT** — stops the same payment from being processed twice.
2. **RECOVER** — checks an uncertain payment before allowing another attempt.
3. **VERIFY** — provides evidence that a payment settled, from Stellar ledger records.

## What makes it different? (15 seconds)

The core innovation is **Cross-Channel Payment Intent Protection**: one business obligation, exactly one execution claim, whichever channel asks. Stellar sees each attempt as a new valid transaction; SDP tracks only its own tenant record; a wallet signs a duplicate as easily as the original. Praesidium recognises the same obligation across all of them: ALLOW once, DUPLICATE before signing, CONFLICT if the payload changed, HOLD / UNKNOWN when unprovable — every decision with a verifiable receipt. It complements the SDK, Horizon/RPC, SDP, wallets, and signers; it replaces none of them ([compare.html](../compare.html), or `npm run why:praesidium`).

Credibility in one line: JavaScript runs the product; Rust is the same decision rules written independently — a rulebook and a referee. They never call each other at runtime; identical fixtures feed both and CI fails unless every decision matches byte-for-byte. Detail lives in the technical reference, not here.

## How can I verify the demo?

- **Browser, no install:** [live demo](https://mohamad824.github.io/stellar-praesidium/) (60-second flow), then the [dashboard](https://mohamad824.github.io/stellar-praesidium/dashboard.html) (demo data labelled SIMULATION).
- **Terminal:** `npm ci && npm run demo:60` — offline, exit 0 only on 4/4 PASS. Innovation: `npm run demo:channels` (one obligation, three channels, one ALLOW); independent processes sharing one PostgreSQL: `npm run demo:postgres:channels` (NOT RUN without a database, executed in CI). Claims and evidence: [PROOF-MATRIX.md](PROOF-MATRIX.md).

## What is proven, simulated, and not yet validated?

| Category | What it covers |
|---|---|
| Proven (operator-run) | JS 670 pass / 0 fail / 32 skipped (PostgreSQL suites in CI), Rust 65 pass; real testnet: 100-payment operator run, SDP 7.2.0 disbursement at ledger 6434451, x402 settlement at ledger 6443840 |
| Simulated (labelled) | Dashboard demo data, the 500-payment scenario, browser-flow fixtures, fault injection |
| Not yet validated | Pilot operator 0, independent reviewer 0, security audit 0, willingness-to-pay not measured, not production-ready, shared PostgreSQL is not proof of production HA |

Technical detail: [INDEX.md](INDEX.md) · [../ARCHITECTURE.md](../ARCHITECTURE.md) · [../SECURITY.md](../SECURITY.md) · [../CLAIMS.md](../CLAIMS.md).
