# Competitive Differentiation — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: ec2a7c2
timestamp: 2026-12-26
reproduction: npm ci && npm run demo:operator-need && npm run judge:path
result: market-fit transformation at anchor ec2a7c2; JS 659 pass / 0 fail / 32 skipped operator-run; pilot 0, independent reviewer 0, no customer validation claimed
validation: operator-run
-->

Individual capabilities exist elsewhere; the claim is the integrated loop.
No competitor is claimed unable to perform a function without evidence.

| Alternative | What it does well | Where Praesidium adds value |
|---|---|---|
| Stellar simulation / wallet preflight | catches some failures pre-signing | batch risk summary + duplicate guard + recovery + receipts in one workflow |
| Payment orchestration / SDP | sends disbursements at scale | assurance layer beside SDP: validate, reserve, recover, prove |
| Transaction monitoring | observes outcomes | explicit UNKNOWN state machine that refuses blind reissue |
| Reconciliation tools | matches records after the fact | one-to-one ledger reconciliation tied to reservations/receipts |
| On-chain guardrail vaults (sampled field) | enforcement on-chain | recovery/reconciliation/evidence depth; Praesidium has no vault enforcement |
| x402 recovery tools (sampled field) | narrow agent-payment recovery | batch operator scope beyond x402; adapters here are mapping-only |

Differentiation = pre-execution validation + duplicate protection + execution
controls + UNKNOWN recovery + ledger-backed verification + verifiable receipts,
with no custody. Weaknesses: pilot 0, no independent reviewer,
testnet only, no consumer surface, not production-ready. Field sampling basis: COMPETITIVE-DIFFERENTIATION.md (23 Dec 2026, ~95 builds).

## Operator-need differentiation (27 Dec 2026, A-F test)

| Capability | Existing infrastructure (documented) | Praesidium |
|---|---|---|
| Transaction construction/signing/submission | SDK, wallet, SDP do this | does not sign or submit |
| Replay of the same transaction | protocol sequence + Horizon | not claimed as ours |
| Disbursement tracking in one tenant | SDP, credited | complements, sits beside |
| Business-obligation identity across channels | only if operator persists one obligation key everywhere | implemented (tenant+obligation, canonical payload) |
| Payload conflict on same obligation | same-key parameter check (Stripe-style) | CONFLICT with changed fields, any channel |
| UNKNOWN recovery policy | client polling by hash (Horizon docs) | fail-closed hold, evidence-bound recovery |
| Proof-carrying decision receipts | not in SDK/Horizon/SDP scope | hash-chained, independently verifiable |

Verdict: complement, not duplication — and demand NOT VALIDATED
(pilot 0, interviews 0). Evidence: OPERATOR-NEED-VALIDATION.md,
CROSS-CHANNEL-PROBLEM-EVIDENCE.md, MARKET-FIT-VERDICT.md;
reproduce with `npm run demo:operator-need`.
