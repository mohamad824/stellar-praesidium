# Pricing Model — HYPOTHESIS

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


No customer has agreed to pay; every price is a hypothesis to test in a
pilot. Source of truth in code: `PRICING_TIERS` in `src/internal/commercial.mjs`.

| Tier | Audience | Price hypothesis | Obligation limit/mo |
|---|---|---:|---:|
| Starter | Small operators | $99/mo | 5,000 |
| Growth | Marketplace/fintech | $499/mo | 50,000 |
| Enterprise | High-volume operators | $2,499/mo | Custom |

Starter: duplicate protection, basic recovery, basic evidence.
Growth adds cross-channel protection, analytics, webhooks, PostgreSQL,
audit exports. Enterprise adds access controls, environments, retention,
SLA/support options. Limits are configurable; validate before charging.
