# Developer Adoption — beachhead, evaluation, roadmap

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node scripts/demo-ecosystem-90.mjs && node examples/starters/marketplace-payouts.mjs
result: self-service evaluation path documented; pilot 0, willingness-to-pay unmeasured, no adoption claimed
validation: operator-run
-->

**Beachhead:** marketplace payout operators on Stellar — recurring
bulk seller payments, several retry paths, real duplicate exposure.
Buyer: payments/platform lead. Technical decision-maker: backend
lead. Daily operator: payout operations. Trigger: first timeout that
forces a "did we pay twice?" investigation. Barrier: integration
effort — answered by the five-minute SDK facade over the existing
signer workflow (PAYMENT-OBLIGATION-STANDARD.md). Payroll and
remittance are secondary expansion markets with starters already
runnable (`examples/starters/`).

**Self-service evaluation (no production data, no operator needed):**
`npm ci && node scripts/demo-ecosystem-90.mjs` (1,000 obligations, three
channels, passport), `node -e "import('./src/obligation.mjs').then(m=>console.log(JSON.stringify(m.runNecessityExperiment(),null,2)))"`,
`npm run demo:channels`, `node scripts/proof.mjs`. Sample assurance passport
comes from the demo; security boundary in ../SECURITY.md; pilot
success criteria in PILOT-EVALUATION-PLAN.md. Self-evaluation is not
customer validation: pilot 0, independent reviewer 0, feedback 0,
willingness-to-pay unmeasured.

**Roadmap.** Phase 1 developer adoption: SDK, quick start, reference
integration, local evaluation (this release). Phase 2 application
integration: marketplace adapter, SDP reference workflow,
cross-channel interoperability, evidence passport (this release,
reference-grade). Phase 3 ecosystem adoption: stable versioned
contracts, compatibility documentation, community feedback process,
backward compatibility — future work, not claimed as done. No grants,
partnerships, or endorsements are claimed.
