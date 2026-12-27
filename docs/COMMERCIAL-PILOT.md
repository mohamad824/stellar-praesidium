# Commercial Pilot — self-service, not yet run externally

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


Pilot count 0. Package: synthetic dataset (`node scripts/demo-marketplace-1000.mjs`),
sandbox demo, integration checklist in
[CUSTOMER-ONBOARDING.md](CUSTOMER-ONBOARDING.md), metrics in
[PILOT-METRICS.md](PILOT-METRICS.md), shadow package
[SHADOW-PILOT-PACKAGE.md](SHADOW-PILOT-PACKAGE.md). Measure duplicate
attempts detected, false positives, UNKNOWN resolution time, manual
interventions, integration effort, operator satisfaction, and estimated
financial impact (assumption-labelled). Self-evaluation is not customer
validation.

## Self-service pilot on your own dataset (27 Dec 2026)

`node scripts/pilot-dataset.mjs -- --csv your-attempts.csv` replays the
operator's own payout-attempt rows (one row per execution attempt:
`obligation_id,payer,beneficiary,amount` required; `channel,asset,
outcome` optional; sample `docs/examples/pilot-dataset-sample.csv`)
twice: BEFORE (no protection — duplicates/conflicts execute) vs AFTER
(the real PraesidiumClient guard — one ALLOW, DUPLICATE/UNKNOWN-retry
blocked, CONFLICT held). Output is a hash-sealed JSON + Markdown report
(`verifyPilotDatasetReport()` detects any edited number; row
authenticity stays AUTHENTICITY_UNVERIFIED). Labelled
OPERATOR-SUPPLIED DATA: running it is not a pilot, blocked exposure is
not realized savings, pilot count stays 0.
