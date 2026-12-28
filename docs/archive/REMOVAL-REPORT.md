# Removal report — hard scope reduction (27 Dec 2026)

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: 9badada
timestamp: 2026-12-27T14:30:00Z
reproduction: npm run demo:60
result: synchronized to anchor 9badada; JS 726 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

Product scope is only PROTECT, RECOVER, VERIFY. Removed from the
primary product experience (UI, judge flow, public API, npm scripts):

| Surface | Disposition |
|---|---|
| MPP mapping, x402 integration, Soroban anchoring | Deprecated from public API/UI/scripts; implementation + dated testnet evidence archived in-repo (`src/integrations.mjs`, `docs/X402-LIVE-TESTNET-20261226.md`, `docs/SOROBAN-ANCHOR.md`) as engineering evidence, not product capability |
| ROI calculator, pricing/commercial analytics | Removed from dashboard and public API; model archived (`src/internal/commercial.mjs`, secondary commercial docs), assumptions only |
| Marketplace risk analytics, policy profiles | Removed from dashboard and public API; archived module `src/internal/marketplace-risk.mjs` |
| Recovery autopilot, automatic failover | Removed from public API/homepage; recovery stays evidence-based, never blind retry, no autonomous execution |
| Benchmark dashboards/CLI | Removed from homepage and npm scripts; CLI retained as archived engineering tool; dated results retained as technical reference |
| Duplicate demos (ecosystem, ecosystem-90, marketplace-1000, operator-need aliases) | npm aliases removed; one judge demo story remains |
| Chaos/failover demo scripts | npm aliases removed; concurrency safety tests retained in CI |

Nothing safety-critical was deleted: cross-channel obligation identity,
atomic exactly-one claim, PostgreSQL coordination, UNKNOWN fail-closed,
exact stroop verification, tamper-evident receipts, tenant isolation,
Rust–JS parity and regression tests remain. Archived modules keep their
tests so evidence stays reproducible; they are not headline claims.

## Final cleanup (27 Dec 2026, later)

Sixteen non-core modules moved to `src/internal/` (Sentinel,
Sentinel Outcomes, Proof Network, Distributed2, Recovery Metrics,
Marketplace Risk, Market Fit, Pilot Dataset, Independent Verifier,
Fault Injection, legacy Top5, Commercial/ROI, Enterprise,
Auto-Failover, Benchmark, Simulator12): internal tooling/evidence
only, removed from the public API (`src/index.mjs`), TypeScript
declarations, and the published tarball (`!src/internal`).
The legacy `./top5` package subpath and the `pilot:dataset` npm
script were removed; `@x402/core` / `@x402/stellar` devDependencies
and the x402 live script (with its test) were deleted — dated x402
testnet evidence remains as a historical record. Core Protect /
Recover / Verify, PostgreSQL coordination, exact-stroop ledger
verification, UNKNOWN fail-closed, and Rust-JS parity are unchanged.
