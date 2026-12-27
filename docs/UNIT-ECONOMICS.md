# Unit Economics — ASSUMPTION throughout

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


No measured customers, CAC, or willingness-to-pay. Model:
`unitEconomics()` and `calculateRoi()` in `src/internal/commercial.mjs`; ROI
scenarios in [ROI-VALIDATION.md](ROI-VALIDATION.md) (zero-benefit $0 first).

Scenarios (ASSUMPTION): conservative 5 Growth customers, base 25,
optimistic 100 — MRR $2,495 / $12,475 / $49,900 at the $499 hypothesis,
before infrastructure and support costs the operator must supply.
Gross margin = (price − infra − support) / price. Break-even subscription
for a customer equals modelled potential benefit; at zero duplicate and
UNKNOWN rates the benefit and break-even price are exactly $0.
