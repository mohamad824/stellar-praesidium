# Final Simplification — before/after (27 Dec 2026)

<!-- docs-consistency: v1
status: current
commit: 0388e26
timestamp: 2026-12-27
reproduction: npm run demo:60 && node scripts/docs-consistency.mjs
result: final simplification at anchor 0388e26; JS 670 pass / 0 fail / 32 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Operator-run. Pilot 0, independent reviewer 0, security audit 0,
willingness-to-pay not measured. Not production-ready; shared
PostgreSQL is not proof of production HA.

## What changed

- **One identity everywhere:** "Stellar Praesidium — Cross-Channel
  Payment Intent Protection" plus the one-sentence explanation in
  README; explicitly not a payment processor, wallet, or custodian.
- **README 195 → 185 lines:** judge-path paragraph compressed to the
  four commands a judge needs; benefits labelled PROTECT / RECOVER /
  VERIFY; glossary trimmed 8 → 5 rows; "Read only these five" fixed —
  it listed six items, now exactly five.
- **docs/INDEX.md Layer 1:** was a wall of ~20 report links; now the
  essential five (README, JUDGE-GUIDE, QUICKSTART, PROOF-MATRIX,
  MARKET-FIT) plus four optional plain-language pages. Recent reports
  moved to one compact line in Layer 3 (Evidence Archive).
- **Landing:** supporting text aligned to "Prevent duplicate payouts,
  safely investigate uncertain outcomes, and verify settlement —
  without holding funds or signing transactions." Two CTAs only
  (Try the Demo / How It Works); benefits carry PROTECT/RECOVER/VERIFY.
- **Dashboard:** already Overview / Protect / Recover / Verify /
  Advanced details with decision labels ALLOWED, DUPLICATE BLOCKED,
  CONFLICT DETECTED, NEEDS INVESTIGATION, VERIFIED, UNVERIFIED;
  reference/recipient/amount/status/evidence in the main table, raw
  hashes under Advanced details. Verified, not rebuilt.
- **Regression lock:** `test/final-simplification.test.mjs` (3 tests).

## Removed / merged / not removed

- Removed: repeated explanations and the sixth "read five" item.
- Merged: none — authoritative sources already existed per topic.
- Not removed: any document, script, or legacy name. Audit found
  near-duplicate historical reports (e.g. SECURITY-MODEL /
  SECURITY_MODEL), but they are dated evidence referenced by the
  index and manifest; deleting them would destroy evidence, not
  complexity a judge sees. Judge-facing complexity is controlled by
  Layer 1, not by file count.

## Before / after

| Measure | Before | After |
|---|---|---|
| README lines | 195 | 185 |
| "Read only these five" items | 6 | 5 |
| INDEX Layer 1 report links | ~20 | 5 essential + 4 optional |
| Markdown files in repo | 243 | 244 (this report; none deleted) |
| Judge journey | README → guide → demo | unchanged, fewer detours: hero → Try the Demo → duplicate blocked → UNKNOWN held → VERIFIED |

## Preserved

Rust decision specification + JS runtime, differential/parity tests,
PostgreSQL transactional and cross-instance protection, receipt
integrity, UNKNOWN fail-closed, settlement verification, security
controls, reproducible commands, CI/CodeQL. Simulation stays labelled
SIMULATION; testnet evidence stays separate.
