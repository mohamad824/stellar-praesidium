# Shadow-Mode Pilot Package — ready to send, NOT sent

<!-- docs-consistency: v1
status: current
commit: 6a694c7
timestamp: 2026-12-27
reproduction: node scripts/operator-need-comparison.mjs
result: send-ready shadow pilot package; not sent to any operator; pilot 0, independent reviewer 0
validation: operator-run
-->

**Status: prepared, not sent.** No operator has received this package
in this round, pilot operators 0, interviews 0. Sending it is the
owner's decision; nothing here claims a pilot exists.

## The ask (one paragraph, sendable as-is)

We built Stellar Praesidium, a non-custodial payment-intent layer
that stops one payout obligation being executed twice when retries
arrive through different channels, and holds uncertain outcomes
instead of blind-retrying. We are looking for one marketplace payout
operator to run it in **shadow mode on testnet with synthetic data**
— no real funds, no signing, no production change. It takes one
command to reproduce our evidence (`node scripts/operator-need-comparison.mjs`)
and about 30 minutes to run the shadow check against your own
synthetic payout list. We publish the result either way, including
"this does not solve a problem we have."

## What the operator runs (shadow, testnet, synthetic)

1. `npm ci && node scripts/operator-need-comparison.mjs` — see the A-J comparison.
2. `node scripts/self-service-pilot.mjs -- --network testnet --csv <their
   synthetic hashes>` — read-only recovery report on their hashes.
3. Optional: `node scripts/roi-model.mjs --payouts <n> --avg-usd
   <n> --unknown-rate <their measured rate>` — their numbers, not
   ours; zero-benefit case shown first.

## What we measure (agreed before, reported as-is)

- Duplicate attempts detected / false ALLOW / false DUPLICATE.
- UNKNOWN outcomes held and how evidence resolved them.
- Operator minutes per incident, before vs with the report.
- Integration effort in minutes; blockers verbatim.
- Would they run it on a real payout, and at what price (WTP) —
  "no" is a valid, publishable answer.

## Safety and honesty terms

Testnet and synthetic data only; Praesidium never holds keys, never
signs, never submits; operator data stays theirs; publication only
with written consent (template in OPERATOR-INTERVIEW-KIT.md);
negative results published with the same prominence. Success
thresholds are fixed in PILOT-EVALUATION-PLAN.md before the run,
not fitted after it.
