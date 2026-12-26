# Documentation audit — three-layer hierarchy, 27 Dec 2026

<!-- docs-consistency: v1
status: current
commit: c3318c1
timestamp: 2026-12-26T21:25:00Z
reproduction: node scripts/docs-consistency.mjs
result: JS 616 pass / 0 fail / 31 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

## Problem found

192 Markdown files under `docs/` plus root documents. Judges could not
tell what to read; the same claims were restated in many dated reports,
risking drift. Deleting evidence was not an option.

## Fix: three layers, nothing deleted

`docs/INDEX.md` now opens with three layers:

1. **Judge** — five plain-language items, 60-second product story.
2. **Developer / operator** — quickstart, architecture, demo,
   integration, technical reference, scripts, market evidence.
3. **Archive / reference** — every dated report, audit, and benchmark,
   kept as evidence, labelled historical where applicable, not
   required reading and not current claims.

## Redundancy rule: one authoritative source per topic

Product story → README + JUDGE-GUIDE · claims → CLAIMS.md · test
counts/anchor → TEST-RESULTS.md · security → SECURITY.md · market
need → MARKET-NEED-EVIDENCE.md · demo steps → DEMO.md. Other
documents link to the source instead of restating it; on disagreement
the authoritative source wins and the docs-consistency gate fails
until they agree.

## Consistency verified

- Workflow identical everywhere: VALIDATE → PROTECT → RECOVER →
  VERIFY (four steps, three pillars; VALIDATE inside PROTECT).
- Link check 27 Dec 2026: 184 relative links across INDEX, README,
  JUDGE-GUIDE, and DEMO — 0 broken.
- Evidence classes separated: SIMULATION · CI · REAL TESTNET ·
  PRODUCTION (none yet, pilot 0).
- Plain language in Layer 1; internal terminology confined to
  Layers 2–3.

Video held, BUIDL not submitted. Pilot 0, independent reviewer 0,
security audit 0, willingness-to-pay unmeasured.
