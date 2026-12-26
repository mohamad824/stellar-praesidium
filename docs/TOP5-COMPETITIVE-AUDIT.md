# Top-5 competitive audit — 27 Dec 2026

<!-- docs-consistency: v1
status: current
commit: 5c7db4f
timestamp: 2026-12-26T21:44:00Z
reproduction: npm test && node scripts/docs-consistency.mjs
result: JS 620 pass / 0 fail / 31 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Audit of the actual repository at anchor `5c7db4f` (50 src modules, 89 test
files, Rust kernel, Soroban anchor, PostgreSQL registries, dashboard/demo).

**Genuinely differentiated:** cross-process duplicate-execution prevention
bound to payment intent; deterministic UNKNOWN recovery that never blindly
resends; ledger-bound settlement verification with signed, independently
checkable receipts. Stellar finality and sequence-number replay protection
already exist at protocol level — Praesidium does not claim them; it adds the
operator workflow coordination layer around execution.

**Duplicates existing infrastructure:** none claimed as novel — Horizon/RPC
reads, SDP disbursement, wallet signing stay with Stellar/SDP/wallets.
Praesidium complements Stellar SDK, Horizon/RPC, SDP, and signers; it does
not replace them, holds no custody or private keys, never signs, never
submits.

**Weakest points (unchanged by code):** pilot 0, independent reviewer 0,
security audit 0, willingness-to-pay unmeasured, not production-ready,
shared PostgreSQL is not proof of production HA. Market fit remains 5.5/10.

**Highest-impact, lowest-risk change this round:** the dashboard Overview now
answers the four operator questions up front (safe? already paid? uncertain?
verifiable?) — presentation only, no security logic touched, regression-tested
in `test/top5-transformation.test.mjs`.
