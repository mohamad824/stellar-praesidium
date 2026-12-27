# Strategic Simplification — One Product, One Workflow

<!-- docs-consistency: v1
status: current
commit: b1bf07b
timestamp: 2026-12-27T08:57:00+07:00
reproduction: node --test test/strategic-simplification.test.mjs && npm run demo:60
result: strategic simplification; pilot 0, no independent reviewer
validation: operator-run
-->

**Never Lose Track of a Stellar Payout.** Praesidium protects
marketplace payouts against duplicate execution and uncertain payment
outcomes. One product, one workflow, three primary actions. This
document is the authoritative feature classification; the product story
itself lives in README.md and JUDGE-GUIDE.md.

## One workflow — VALIDATE → PROTECT → RECOVER → VERIFY

Four steps, three pillars; VALIDATE is step 1 inside the PROTECT
pillar, not a fourth pillar.

1. **VALIDATE** — is this payment request valid and safe to process?
2. **PROTECT** — reserve the payment intent once; block duplicate
   execution across channels (Cross-Channel Payment Intent Protection).
3. **RECOVER** — investigate an uncertain outcome from ledger
   evidence; never blindly resend.
4. **VERIFY** — prove the final outcome with checkable Stellar ledger
   evidence and a verifiable receipt.

Every feature must serve this workflow. Anything that does not is
hidden from the primary experience or archived as evidence.

## Three primary actions

The judge-facing surfaces (index, judge page, dashboard) lead with
exactly three actions; everything else sits behind "Advanced details":

1. **Protect a payout** — validate and reserve it once.
2. **Recover a payment** — resolve UNKNOWN without a blind retry.
3. **Verify settlement** — check the ledger evidence and receipt.

## Feature classification

| Class | What | Where it lives |
|---|---|---|
| CORE | Cross-channel intent protection (ALLOW / DUPLICATE / CONFLICT / HOLD / UNKNOWN), UNKNOWN recovery, settlement verification, proof-carrying receipts | Primary surfaces; `src/cross-channel-intent.mjs` |
| SUPPORTING | Rust decision specification + JS parity fixtures, PostgreSQL atomic claim, signed policy/approval, Horizon fallback, Soroban receipt anchor, adversarial tests | Layer 2 docs; SECURITY.md, PROOF-MATRIX.md |
| OPTIONAL | Integrations (SDP, x402), ROI model, pilot kit, benchmarks, specialist scripts | Behind "Advanced details"; Layer 2/3 |
| REDUNDANT | Duplicate explanations of the same claim | Replaced by links to the one authoritative source per topic (docs/INDEX.md) |
| EXPERIMENTAL | MPP mapping, autopilot/firewall/failover internals not in the main workflow | Layer 3 archive; never headline claims |

Nothing security-critical was removed to shrink the surface. Optional
and experimental components are hidden, not deleted, because their
tests and dated evidence remain part of the record.

## The 60-second demonstration

One coherent story, SIMULATION labelled, real engines:
`npm run demo:60` — a marketplace payout is accepted, a duplicate
request is blocked before signing, a timeout leaves the outcome
UNKNOWN, Praesidium investigates instead of blindly resending, and
settlement is verified with checkable evidence. Real testnet evidence
is listed separately and never impersonated by the simulation.

## Market fit, honestly bounded

Target customer: marketplace payout operators paying many sellers on
Stellar. The operational problem — duplicate execution and uncertain
settlement across channels — is not solved end-to-end by the SDK,
Horizon/RPC, SDP, wallets, or signers, each of which Praesidium
complements and none of which it replaces (see compare.html and
MARKET-NEED-EVIDENCE.md). Verified facts, technical demonstrations,
assumptions, and unvalidated claims are kept separate: pilot
operators 0, interviews 0, willingness-to-pay not measured, no
customers, no partnerships, no revenue claimed. The pilot evaluation
package is OPERATOR-DISCOVERY.md plus the pilot plan; improvement is
claimed only when measurements exist.

## Limits that simplification does not hide

Local execution reservation is not network-wide exactly-once
settlement. Shared PostgreSQL is not proof of production HA. This is
not production-ready, and no independent review has happened yet.
