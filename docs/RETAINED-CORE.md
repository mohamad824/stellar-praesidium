# Retained core — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: baf0600
timestamp: 2026-12-27T14:30:00Z
reproduction: npm run judge:path
result: synchronized to anchor baf0600; JS 713 pass / 0 fail / 34 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Never Lose Track of a Stellar Payout. Three responsibilities only:

1. **PROTECT** — one business payment obligation, one execution claim
   across API/worker/manual channels and instances; DUPLICATE and
   CONFLICT blocked before signing; fail-closed.
2. **RECOVER** — UNKNOWN outcomes investigated against Stellar ledger
   evidence; never blind retry; insufficient evidence stays held.
3. **VERIFY** — settlement verified from genuine ledger evidence
   (exact stroops, asset+issuer, sender, destination, memo, ledger),
   with tamper-evident hash-chained receipts anyone can re-check.

Supporting, not product pillars: PostgreSQL shared coordination,
Rust–JS differential parity in CI, Horizon fallback, minimal SDP
reference adapter, tenant isolation/API auth, evidence passport as the
canonical receipt export. Non-custodial: no keys, never signs, never
submits. Complements Stellar SDK, Horizon/RPC, SDP, wallets, signers.

Unvalidated: pilot 0, independent reviewer 0, security audit 0,
willingness-to-pay unmeasured, not production-ready.
