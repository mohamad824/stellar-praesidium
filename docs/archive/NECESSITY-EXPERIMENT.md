# Necessity Experiment — fair baseline vs obligation assurance

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node -e "import('./src/obligation.mjs').then(m=>console.log(JSON.stringify(m.runNecessityExperiment(),null,2)))"
result: identical synthetic workload; baseline exact-replay blocked, cross-channel duplicates accepted; praesidium zero duplicate obligations; pilot 0
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

Question: why add Praesidium instead of writing idempotency checks?
Answer with a reproducible difference, not marketing.

Method (`runNecessityExperiment`, SIMULATION, operator-run): identical
7-attempt workload — exact API replay, worker retry, manual retry,
changed-amount retry, and a second legitimate obligation with its own
worker retry. Baseline is ordinary application idempotency keyed per
request (channel + request id): the common implementation, not a
strawman — it correctly blocks the exact replay. Its documented scope
ends where a retry arrives as a new request on another channel.

Result: baseline accepts 6 attempts, including **4 duplicate
obligations**; Praesidium returns 2 ALLOW (one per genuine
obligation), 4 DUPLICATE, 1 CONFLICT, **0 duplicate obligations
accepted**. Latency is reported by the script per run and is not an
SLO. Limitations: synthetic workload, single process; measures
decision scope, not customer savings, incident rates, or ROI.
Cross-instance scope is proven separately with the PostgreSQL store
(`demo:postgres:channels`, runs in CI).

## Four approaches (master upgrade)

The same workload is also run against stronger baselines, each
implemented at its normal capability (`approaches` in the JSON):

| Approach | Duplicate obligations accepted | Conflict | UNKNOWN recovery | Settlement verification | Evidence passport |
|---|---|---|---|---|---|
| A. Request-level idempotency | 4 | no | none | no | no |
| B. Shared-database business idempotency (unique tenant+business reference, atomic, payload check) | **0** | yes | blocked but unresolved | no | no |
| C. Queue-level deduplication | 5 | no | none | no | no |
| D. Praesidium | **0** | yes | held, then ledger-resolved | yes | yes |

Acknowledged plainly: **baseline B already prevents duplicate
obligations** and detects payload conflict. Praesidium's measured
value beyond B is the UNKNOWN lifecycle with fail-closed recovery,
ledger-bound settlement verification, and portable evidence — not
duplicate prevention alone. Queue deduplication (C) only covers
queued redelivery; direct API/manual paths bypass it.
