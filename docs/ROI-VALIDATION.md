# ROI Validation — every unmeasured number is an ASSUMPTION

<!-- docs-consistency: v1
status: current
commit: 6a694c7
timestamp: 2026-12-27
reproduction: node scripts/roi-model.mjs
result: illustrative ROI scenarios, zero measured savings; pilot 0, independent reviewer 0
validation: operator-run
-->

Praesidium has measured **no** customer savings (pilot 0). Model:
`scripts/roi-model.mjs`, all inputs editable. Variables: monthly
payouts, average payout, UNKNOWN rate, blind-retry duplicate rate,
manual minutes/incident, ops cost/hour, recovery rate — all
ASSUMPTION until an operator supplies measured values.

| Scenario (ASSUMPTION) | Uncertain/mo | Duplicates avoided/mo | Total avoided/mo |
|---|---:|---:|---:|
| Zero-benefit (UNKNOWN rate 0) | 0 | 0 | $0.00 |
| Low: 5,000 payouts, $40 avg, 0.2% UNKNOWN | 10 | 0.80 | $98.67 |
| Base: 20,000, $75, 0.5% UNKNOWN | 100 | 18.00 | $2,925.00 |
| High: 100,000, $120, 1% UNKNOWN | 1,000 | 285.00 | $69,825.00 |

Break-even (ASSUMPTION): at base inputs each uncertain payout is
worth 0.9 x (0.2 x $75 + 0.5h x $35) = $29.25 avoided; against an
assumed $500/mo implementation+run cost, break-even is ~17 uncertain
payouts/mo, i.e. an UNKNOWN rate of ~0.085% at 20,000 payouts/mo.
Sensitivity (computed by `sensitivity()` in the model, base case):
UNKNOWN rate x0.5/x1/x2 = $1,462.50 / $2,925.00 / $5,850.00 per
month; average payout or duplicate rate x0.5/x2 = $2,250.00 /
$4,275.00; manual minutes x0.5/x2 = $2,137.50 / $4,500.00. The
single input a pilot must measure first is the UNKNOWN rate:
break-even at base assumptions is ~0.085% (computed by
`breakEvenUnknownRate()`, tested to reproduce the $500 cost).
Sensitivity: value is linear in UNKNOWN rate, payout size, and
duplicate rate — halve any one and the base case halves; at UNKNOWN
rate 0 the value is exactly $0. These are estimates to test in a
pilot, never actual savings.

## ROI engine v2 — four separate quantities (27 Dec 2026)

`calculateRoi()` (`src/internal/commercial.mjs`) never conflates: **exposure**
(gross duplicate value at risk), **expected loss** (exposure × editable
`duplicateLossProbability`, default 0.5), **realized loss**
(operator-observed only; `null` = NOT MEASURED, never derived, never
added to benefit), and **cost saving** (investigation cost × editable
`investigationReductionRate`). Expected benefit = expected loss ×
editable `preventionEffectiveness` + cost saving. `roiSensitivity()`
varies every editable assumption ×0.5/×1/×2 so the operator sees which
unmeasured input the verdict hinges on; the dashboard ROI calculator
exposes the same inputs and sensitivity. All outputs remain ASSUMPTION
projections — pilot 0, no observed customer savings.
