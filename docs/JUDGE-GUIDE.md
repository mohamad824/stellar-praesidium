# Judge Guide — Stellar Praesidium (60 seconds)

<!-- docs-consistency: v1
status: current
commit: cba5604
timestamp: 2026-12-28T15:25:00+07:00
reproduction: npm run demo:60
result: synchronized to anchor cba5604; JS 806 pass / 0 fail / 35 skipped operator-run; pilot 0, independent reviewer 0, no security audit, not production-ready
validation: operator-run
-->

**Never Lose Track of a Stellar Payout.** Payment assurance infrastructure for marketplace payout operators. It prevents duplicate execution of the same payout obligation through its gate, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar. Non-custodial: it holds no keys and never signs or submits.

## What is Stellar Praesidium? (15 seconds)

The one-sentence answer is above. What follows is the whole product.

## What problem does it solve? (15 seconds)

A marketplace pays hundreds of sellers on Stellar. A payout can be sent twice, a timeout can hide whether a seller was paid, and the operator may be unable to prove what settled. Resending an uncertain payment can pay twice; waiting strands the seller. Concrete case: paying 500 sellers, one payout times out — without Praesidium a blind retry can pay twice; with it the duplicate presented through the gate under the same stable reference is blocked, the original is reconciled, and settlement evidence is shown. It does not eliminate every failure.

## Who needs it?

Marketplace payout operators paying many sellers through Stellar — especially when the same payout can arrive through an API, a worker retry, a recovery process, a second instance, or a manual re-send. The reachable first design partner is narrower: a batch disbursement operator already on Stellar (the SDP operator class) or an anchor/batch sender; introductory outreach sent 25 Dec 2026; a shadow-replay follow-up was sent 28 Dec 2026 to 8 operators; Palremit replied 'No' on 28 Dec 2026 at 16:01; pilot 0; marketplace is the expansion segment.

Honest status: no customers yet, pilot 0, willingness-to-pay unmeasured. What can be checked today:

- Bulk payouts on Stellar are real and growing: SDP moved $4.2M year-to-date, +50% quarter-on-quarter (SDF Q3 2025). This proves the workflow exists, not that operators feel this exact pain.
- Failed payouts on Stellar are visible: 94–205 payout-class failures per 5,000-transaction mainnet window in a short operator-run scan 23–25 Dec 2026. Weak label: the denominator is all transactions, so this is a count in a short window, not a failure rate; how often outcomes are UNKNOWN cannot be measured from failure counts.
- Footnote only: APQC's median 1.5% duplicate/erroneous disbursements is conventional accounts payable — the error class exists in operations generally; it is not Stellar evidence and no ROI number derives from it.

Sources and what they do not prove: [MARKET-FIT.md](MARKET-FIT.md).

## How does it work? (15 seconds)

Workflow: **PROTECT → RECOVER → VERIFY**. Checking a payment is valid is the first part of PROTECT.

1. **PROTECT** — checks the payment is valid, then stops the same payment from being processed twice through the gate (same tenant, stable reference, same shared store).
2. **RECOVER** — checks an uncertain payment before allowing another attempt.
3. **VERIFY** — provides evidence that a payment settled, from Stellar ledger records.

## What makes it different? (15 seconds)

The core innovation is **Cross-Channel Payment Intent Protection**: one business obligation, at most one execution permission per tenant + obligation, whichever channel presents the same stable business reference through the gate against the same shared store. Stellar sees each attempt as a new valid transaction; SDP tracks only its own tenant record; a wallet signs a duplicate as easily as the original. Praesidium recognises the same obligation across all of them: ALLOW once, DUPLICATE before signing, CONFLICT if the payload changed, HOLD / UNKNOWN when unprovable — every decision with a verifiable receipt. It complements the SDK, Horizon/RPC, SDP, wallets, and signers; it replaces none of them.

**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.

**Compare, in short:** SDK builds, Horizon/RPC submits and reads, SDP disburses, wallet/signer authorizes — none recognises two channels meaning the same payout. That recognition is Praesidium.

Why trust the decisions? JavaScript runs the product; the same rules written independently in Rust are internal testing only (a rulebook and a referee), not a product feature — the two never call each other, and identical cases must decide identically or the build fails.

## How can I verify the demo?

- **Browser, no install:** [live demo](https://mohamad824.github.io/stellar-praesidium/) (60-second flow), then the [dashboard](https://mohamad824.github.io/stellar-praesidium/dashboard.html) guided demo — the production engine decides in your browser (press API/Worker/Manual in any order; REAL ENGINE · SIMULATION payment, no money moves; receipts verifiable, tamper rejected; **Attack the gate** panel: race/one-stroop/cancel-resubmit against the same engine; **Shadow replay** panel: paste/open your own payout-attempt CSV and the guard replays it locally in the tab, sealed report downloadable — operator-supplied data, not a pilot). Developer golden path: `npm run example` (package not on npm yet — git install in QUICKSTART).
- **Terminal:** `npm ci && npm run demo:60` — offline, exit 0 only on 4/4 PASS. Innovation: `npm run demo:channels` (the same payout via API, worker retry, and manual resend, same stable reference and store — exactly one execution permission in that demo); independent processes sharing one PostgreSQL: `npm run demo:postgres:channels` (NOT RUN without a database, executed in CI). Claims and evidence: [PROOF-MATRIX.md](PROOF-MATRIX.md). Full validation: `npm run validate`.

## What is proven, simulated, and not yet validated?

| Category | What it covers |
|---|---|
| Proven (operator-run) | JS 806 pass / 0 fail / 35 skipped locally (PostgreSQL-gated + multihost/netns chaos gates, run in CI), Rust 65 pass; real testnet: 100-payment operator run, SDP 7.2.0 disbursement at ledger 6434451 (archived secondary: x402 settlement at ledger 6443840) |
| Simulated (labelled) | The demo payment itself (engine and receipts are production code), the 500-payment scenario, browser-flow fixtures, fault injection |
| Not yet validated | Pilot operator 0, independent reviewer 0, security audit 0, willingness-to-pay not measured, not production-ready, shared PostgreSQL is not proof of production HA |
Deprecated extras (x402, ROI, analytics, benchmarks, MPP) are archived outside the product ([archive/REMOVAL-REPORT.md](archive/REMOVAL-REPORT.md)); the product is PROTECT, RECOVER, VERIFY ([archive/RETAINED-CORE.md](archive/RETAINED-CORE.md)). Technical reference (not required reading): [INDEX.md](INDEX.md) · [../ARCHITECTURE.md](../ARCHITECTURE.md) · [../SECURITY.md](../SECURITY.md) · [../CLAIMS.md](../CLAIMS.md). **Reading path 2/7** · Previous: [1. README](../README.md) · Next: [3. Quickstart](../QUICKSTART.md).
