# Proof Matrix — every claim, its test, its limit

<!-- docs-consistency: v1
status: current
commit: c2730c3
timestamp: 2026-12-28T15:25:00+07:00
reproduction: node scripts/proof.mjs -- --json
result: synchronized to anchor c2730c3; JS 806 pass / 0 fail / 35 skipped operator-run; pilot 0, independent reviewer 0, no security audit, not production-ready
validation: operator-run
-->

**How to read this page, in plain language.** Each row is one claim,
the test that checks it, what the test showed, where it ran, and what
it does *not* prove. Run `node scripts/proof.mjs` to reproduce the core claims
offline (add `--json` for machine-readable output; it records the
exact commit and fails loudly if anything breaks).

Evidence labels, weakest to strongest: **SIMULATION** (practice data,
no real payment) · **AUTOMATED TEST** (code checked by code) ·
**OPERATOR-RUN** (we ran it ourselves) · **TESTNET** (real Stellar
test network, no real money) · **INDEPENDENTLY VERIFIED** (none yet) ·
**PRODUCTION** (none yet). A weaker label never proves a stronger one.

| Claim | Test | Evidence | Environment | Limitation |
|---|---|---|---|---|
| Duplicate prevention | `node scripts/proof.mjs`, guard suites | DUPLICATE_BLOCKED before signing | SIMULATION + AUTOMATED TEST | At most one execution permission per tenant + obligation (stable business reference) through the gate against the same shared store; not a network-wide exactly-once guarantee — manual/out-of-gate payments, a new reference, or separate stores cannot be prevented; UNKNOWN is unproven, not FAILED |
| Cross-channel retry protection | `node scripts/why-praesidium.mjs` | SECOND_PAYMENT_BUILDABLE vs blocked | SIMULATION, baseline modelled | SDP not run in scenario; SDP tracks own tenant disbursements |
| Cross-channel payment intent protection | `npm run demo:channels`, test/cross-channel-intent.test.mjs | one ALLOW / DUPLICATE / CONFLICT / HOLD / UNKNOWN, proof-carrying receipts | SIMULATION + AUTOMATED TEST | Same stable reference through the gate against the same shared store only (memory=process, file=host, PostgreSQL=shared DB); not network-wide exactly-once, not production HA; pilot 0 |
| PostgreSQL cross-instance coordination | `npm run demo:postgres:channels` (CI postgres job, PASS marker required) | independent processes 2/4/16 concurrent exactly one ALLOW, restart no second ALLOW, CONFLICT, UNKNOWN held, crash before commit rolled back, crash after commit claim survived, unreachable DB error never false ALLOW | REAL POSTGRESQL (CI + operator-run local), fixture obligation, nothing signed/submitted | One database; not production HA; NOT RUN (exit 2) without PostgreSQL, never simulated |
| Rust–JS intent parity | test-vectors/intent-differential.json consumed by test/intent-differential.test.mjs + rust/tests/intent_differential.rs | canonical identity/payload hashes, amount/asset/destination validation, decisions, recovery outcomes, receipt hash byte-identical | AUTOMATED TEST (operator-run) | Storage/coordination is JS-side; ASCII fixtures; not independent validation |
| UNKNOWN recovery | demo:60 stage 3 | UNKNOWN_HELD (unproven, not FAILED), no reissue | SIMULATION; testnet S6/S7 referenced | Fixture hash not a real transaction |
| Settlement verification | ledger-settlement suites | VERIFIED only on full intent match | AUTOMATED TEST + TESTNET evidence file | Payment operation only |
| Evidence integrity | receipt suites, tamper rejected | seal/verify + tamper FAIL | AUTOMATED TEST | Author-run verifier |
| Signing authorization | signing-gate suites | burn single-use, replay rejected | AUTOMATED TEST | Forms A/B/C scoped in SECURITY |
| PostgreSQL concurrency | CI postgres suites (part of the 35 locally skipped: PostgreSQL-gated + multihost/netns chaos gates) | exactly one winner | CI | Shared DB, not production HA proof |
| Multi-instance behavior | CI two-VM 16/16 | duplicate=0, lost sync-acked=0 | CI | Manual promote; no orchestrator proof |
| Testnet verification | docs/TESTNET-EVIDENCE-10.json, SDP ledger 6434451 (archived secondary: x402 ledger 6443840) | hashes/ledgers recorded, Horizon-checkable | TESTNET, operator-run | Not independently reproduced; pilot 0 |

| Batch safety gate / timeline / reconciliation / exception queue / audit export | `test/batch-assurance.test.mjs`, CI PostgreSQL job | duplicate excess from ledger attributes without obligationId; memo type+value bound; CSV tamper fails by regeneration; exception queue + batch integration EXECUTED markers required in CI (`scripts/batch-integration.mjs`, recorded REAL TESTNET ledger 6483203, not re-fetched) | SIMULATION/CI + recorded testnet evidence | no pilot, no independent validation |
| Browser guided demo decides with production engine | `assets/engine-demo.mjs` + `src/obligation.mjs` (memory store), `test/real-engine-demo.test.mjs`, dashboard channel buttons any order | ALLOW once in any channel order, DUPLICATE/CONFLICT/UNKNOWN/SETTLED from `decideIntent`, hash-chained receipts verify, tampered copy rejected; browser import graph has no Node/SDK imports | REAL ENGINE · SIMULATION payment (no money moves) | simulated payment + simulated settlement evidence; not a pilot, not production |
| Fresh testnet E2E at this anchor | `node scripts/demo-e2e-external.mjs`, `docs/e2e-external-workflow-evidence.json` | one ALLOW, two DUPLICATE before signing, CONFLICT, UNKNOWN held, settled exactly once ledger 6483203 tx `242e4a52…45ca2`, unguarded control arm double-paid | REAL TESTNET OPERATOR-RUN 28 Dec 2026 | disposable friendbot accounts, 1 XLM testnet, pilot 0 |
