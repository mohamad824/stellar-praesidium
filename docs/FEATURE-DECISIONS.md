# Feature decisions — 27 Dec 2026

<!-- docs-consistency: v1
status: current
commit: 8e58093
timestamp: 2026-12-26T21:44:00Z
reproduction: npm test && node scripts/docs-consistency.mjs
result: JS 662 pass / 0 fail / 32 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Classification of existing capability; nothing removed this round — dependency
checks in prior audits showed internal names are load-bearing (public exports,
security suites), so removal would break guarantees for cosmetic gain.

- CORE: payment protection (intent binding, idempotency, duplicate block
  before signing), safe recovery (UNKNOWN held, ledger reconciliation, no
  blind retry), verifiable settlement (ledger evidence, signed receipts).
- DIFFERENTIATOR: cross-process exactly-once reservation and authorization
  consumption over shared PostgreSQL; deterministic recovery decisions;
  independently verifiable receipt chain.
- SUPPORTING: Rust decision specification bound to JavaScript by parity and
  differential tests (JavaScript is the runtime; Rust is not invoked by the
  demo), Soroban receipt anchoring inside VERIFY, semantic documentation
  gate, Horizon fallback with honestly labelled stale cache.
- EXPERIMENTAL (kept out of the judge journey): x402 live testnet settle
  demonstrated operator-run; MPP mapping-only.
- REDUNDANT: none removed; historical names (Aegis shim, GateCheck/SettleBack
  provenance) are labelled historical, not active product identity.

Exactly-once is a local reservation/authorization guarantee; external network
execution guarantees remain Stellar's. No production HA is claimed.
