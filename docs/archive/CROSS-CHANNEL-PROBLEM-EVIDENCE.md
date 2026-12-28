# Cross-Channel Problem Evidence — A-F comparative test

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: 6a694c7
timestamp: 2026-12-27
reproduction: node scripts/operator-need-comparison.mjs -- --json
result: A-F three-arm comparison, SIMULATION; pilot 0, independent reviewer 0
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

**SIMULATION.** Real Praesidium engine, deterministic fixtures,
in-memory store (one process). Baseline arms modelled from documented
semantics above; SDP not run. No duplicate payment occurred.

One obligation (seller-1048, 250 USDC): A API · B worker retry, new
request ID · C recovery process · D second instance · E manual
resubmission after timeout · F amount changed to 500.

| Arm | Accepted claims | Duplicate accepted | Conflict detected | UNKNOWN held |
|---|---:|---:|---|---|
| No guard (modelled) | 6 | 4 | no | no |
| Standard idempotency, key per request (modelled) | 6 | 4 | no | no |
| Praesidium (real engine) | 1 | 0 | yes (F) | yes (B-E) |

Fairness control: standard idempotency with the SAME key reused
replays safely, and one obligation-derived key persisted across all
channels would also block B-E — that is building this intent layer
by hand. Praesidium false ALLOW 0, false DUPLICATE 0 (next month's
obligation ALLOWs), settled exactly once from bound ledger evidence,
receipt chain verifies. Extra paths G-J (same command, real engine): G claim survives
restart over the single-host file store (retry after restart =
DUPLICATE, chain verifies); H 16-attempt burst, exactly 1 ALLOW /
15 held (in-process; cross-instance is the PostgreSQL demo);
I cancelled obligation resubmitted = CONFLICT; J same obligationId
under a different tenant ALLOWs (no cross-tenant false duplicate).
Cross-instance scope is proven separately
by `npm run demo:postgres:channels` (shared PostgreSQL), not by this
one-process demo.
