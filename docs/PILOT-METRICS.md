# Pilot Metrics — SYNTHETIC until an external operator runs it

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


Computed by `pilotMetrics()` in `src/internal/commercial.mjs`: duplicate attempts
detected, false-positive rate, mean UNKNOWN resolution minutes, manual
interventions. Financial impact uses `calculateRoi()` with operator
inputs labelled ASSUMPTION. Success criteria are agreed before the pilot;
no external pilot, feedback, or willingness-to-pay exists yet.
