# Removal report — hard scope reduction (27 Dec 2026)

Product scope is only PROTECT, RECOVER, VERIFY. Removed from the
primary product experience (UI, judge flow, public API, npm scripts):

| Surface | Disposition |
|---|---|
| MPP mapping, x402 integration, Soroban anchoring | Deprecated from public API/UI/scripts; implementation + dated testnet evidence archived in-repo (`src/integrations.mjs`, `docs/X402-LIVE-TESTNET-20261226.md`, `docs/SOROBAN-ANCHOR.md`) as engineering evidence, not product capability |
| ROI calculator, pricing/commercial analytics | Removed from dashboard and public API; model archived (`src/commercial.mjs`, secondary commercial docs), assumptions only |
| Marketplace risk analytics, policy profiles | Removed from dashboard and public API; archived module `src/marketplace-risk.mjs` |
| Recovery autopilot, automatic failover | Removed from public API/homepage; recovery stays evidence-based, never blind retry, no autonomous execution |
| Benchmark dashboards/CLI | Removed from homepage and npm scripts; CLI retained as archived engineering tool; dated results retained as technical reference |
| Duplicate demos (ecosystem, ecosystem-90, marketplace-1000, operator-need aliases) | npm aliases removed; one judge demo story remains |
| Chaos/failover demo scripts | npm aliases removed; concurrency safety tests retained in CI |

Nothing safety-critical was deleted: cross-channel obligation identity,
atomic exactly-one claim, PostgreSQL coordination, UNKNOWN fail-closed,
exact stroop verification, tamper-evident receipts, tenant isolation,
Rust–JS parity and regression tests remain. Archived modules keep their
tests so evidence stays reproducible; they are not headline claims.
