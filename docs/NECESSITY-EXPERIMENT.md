# Necessity Experiment — fair baseline vs obligation assurance

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: npm run experiment:necessity
result: identical synthetic workload; baseline exact-replay blocked, cross-channel duplicates accepted; praesidium zero duplicate obligations; pilot 0
validation: operator-run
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
