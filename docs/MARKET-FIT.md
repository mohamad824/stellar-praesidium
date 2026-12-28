# Market Fit — need evidence, verdict, and commercial hypotheses (honest)

<!-- docs-consistency: v1
status: current
commit: 49945b7
timestamp: 2026-12-28T13:10:00+07:00
reproduction: npm run demo:channels
result: merged market-need evidence, verdict, ROI and commercial hypotheses, assumption-labelled; pilot 0, no independent reviewer, willingness-to-pay unmeasured
validation: operator-run
-->

One authoritative market document (merged 28 Dec 2026 from
market-fit, market-need evidence, market-fit verdict, ROI validation,
and the commercial/pricing/unit-economics/enterprise notes).
Workflow: **PROTECT → RECOVER → VERIFY**.

**In plain language:** the problem is real and measurable, but no
operator has tried Praesidium yet. This page separates what is
measured from what is only assumed, so nobody mistakes an estimate
for demand.

Primary segment: marketplace payout operators using Stellar.
Secondary: payroll, remittance, batch disbursement.
Buyer/problem mapping: this document (market-need evidence section). Pilot
instrument: docs/PILOT-KIT.md.

Measured so far: synthetic tests, operator-run tests, and testnet
evidence only. Real customer pilots: **pilot 0** (outreach status:
docs/PILOT-KIT.md). Paid evidence: 0. Independent
validation: independent reviewer 0. Product-market fit is NOT
claimed until an operator runs a pilot and the measurements in
the pilot plan exist. Instruments ready: operator interview
(docs/PILOT-KIT.md), pilot onboarding + success criteria
(docs/PILOT-KIT.md, docs/PILOT-KIT.md),
willingness-to-pay (this document (ROI section)), pain evidence from
public mainnet data (this document (market-need evidence section)), competitor comparison
(docs/INNOVATION-DIFFERENTIATION.md).

### ROI model — every input is an assumption

No input below is measured. Each is labelled **ASSUMPTION** and the
pilot exists to replace them with operator numbers. Formula:

```text
monthly avoided cost = payouts/month × incident rate
                       × cost per incident × avoidable fraction
```

| Input | Low | Base | High | Status |
|---|---:|---:|---:|---|
| Payouts/month | 20,000 | 20,000 | 20,000 | ASSUMPTION (mid-size operator) |
| Duplicate/UNKNOWN incident rate | 0.02% (4/mo) | 0.1% (20/mo) | 0.3% (60/mo) | ASSUMPTION (unmeasured) |
| Cost per incident (support + manual reconciliation + expected unrecovered duplicate share) | $30 | $75 | $150 | ASSUMPTION (unmeasured) |
| Avoidable fraction with PROTECT/RECOVER | 70% | 70% | 70% | ASSUMPTION (pilot measures it) |
| **Monthly avoided cost** | **$84** | **$1,050** | **$6,300** | computed from assumptions |
| Annual avoided cost | $1,008 | $12,600 | $75,600 | computed from assumptions |
| Price hypothesis | $299/mo | $299/mo | $299/mo | ASSUMPTION (untested) |
| Avoided ÷ price | 0.28× (loses money) | 3.5× | 21× | computed from assumptions |

Reading: at the low assumption corner the product does not pay for
itself; at base/high it does. Which corner is real is exactly what
pilot 0 leaves unknown — incident rate and cost per incident are
the two measurements that decide it, and both are in the pilot
plan's measurement table. Quoting the base or high row without the
assumption labels would be fabrication; this page is the labelled
version.

### What would change the status

One external operator completing docs/PILOT-KIT.md with
published measurements moves pilot 0 → 1 and replaces the
assumption rows it measures. The full evidence pathway — what
counts, what does not, and which artifact must be published for
customer, pilot, reviewer, audit, and willingness-to-pay — is in
[INDEPENDENT-VALIDATION.md](INDEPENDENT-VALIDATION.md#the-largest-weakness-and-how-each-evidence-gap-closes).
Until then: pilot 0, reviewer 0, audit none, willingness-to-pay
unmeasured, demand unproven, stated on every surface.

## Market-need evidence — public, checkable, honestly bounded

**Pilot 0. Independent reviewer 0. Willingness-to-pay unmeasured.**
Nothing on this page is Praesidium adoption, traction, or customer
evidence. It answers one narrower question with public sources anyone
can refetch: is the problem Praesidium addresses — bulk payouts where
a duplicate or an uncertain outcome costs real money — real?

### 1. Bulk payouts on Stellar already happen at scale

- Claim: through the Stellar Disbursement Platform (SDP), partners
  including GIZ, UNDP, and the World Food Programme processed **$4.2M
  year-to-date, +50% quarter-over-quarter** (Q3 2025).
- Source: Stellar Development Foundation, Q3 2025 quarterly report —
  https://stellar.org/blog/foundation-news/q3-2025-quarterly-report
  (accessed 26 Dec 2026).
- Proves: organizations already send bulk payouts on Stellar, and
  volume is growing — the operator workflow Praesidium assures exists.
- Does not prove: that those operators have duplicate/UNKNOWN pain,
  or that any of them wants Praesidium. SDP is complementary
  infrastructure Praesidium sits beside, not a competitor it replaces.

### 2. Duplicate/erroneous disbursements are a measured problem

- Claim: APQC Open Standards Benchmarking puts the **median
  organization at 1.5% of disbursements duplicate or erroneous**
  (top performers ≈0.8%, bottom performers ≈2.0%).
- Sources (secondary reporting of APQC, labelled as such):
  https://ramp.com/blog/accounts-payable/accounts-payable-error-reduction
  and https://www.corpay.com/resources/blog/duplicate-payment
  (both accessed 26 Dec 2026; APQC's own benchmark is paywalled).
- Proves: in conventional accounts payable, duplicate/erroneous
  disbursement is a benchmarked, material error class — tenths of a
  percent even for top performers.
- Does not prove: the rate on Stellar, or for marketplace seller
  payouts specifically. It is an adjacent-operations benchmark, used
  only to show the error class is real, never as a Praesidium saving.

### 3. Payout-class failures are visible on Stellar mainnet

- Claim: **94–205 payout-class failures per 5,000-transaction mainnet
  window** scanned 23–25 Dec 2026 (trading-bot failures excluded).
- Source: operator-run daily scan of public ledger data, refetchable
  at https://github.com/mohamad824/stellar-settleback/blob/daily-scan/docs/daily-scan.md
  — method and labels in this document (market-need evidence section).
- Proves: recipients not paid and manual investigations happen on
  Stellar today, in classes preflight can catch (`op_no_trust`,
  `op_underfunded`, `op_no_destination`).
- Does not prove: how often outcomes are UNKNOWN (invisible in
  failure counts by construction), or that senders were marketplaces.

### What would turn need into market fit

One external operator running docs/PILOT-KIT.md and
publishing the result; a measured incident rate and cost per incident
replacing the labelled assumptions in this document; any
willingness-to-pay signal. Until then Market Fit stays the weakest
category and product-market fit is not claimed.

## Verdict — PARTIALLY VALIDATED problem, NOT VALIDATED demand

1. **Is the cross-channel duplicate problem real?** Yes as a
   mechanism: Stellar replay protection is per-transaction, Horizon
   timeout leaves UNKNOWN to the client, and per-request idempotency
   keys do not recognise a retry with a new key (A-F: 4 duplicate
   claims accepted in both modelled baselines).
2. **Relevant to Stellar operators?** Plausibly: SDP volume is real
   and growing ($4.2M YTD Q3 2025), payout-class failures are
   visible on mainnet — but no named operator has reported this pain
   to us. Frequency on Stellar is unmeasured.
3. **Is existing infrastructure enough?** Inside one SDP tenant or
   one persisted obligation key, largely yes — credited, not denied.
   Across channels/batches/manual resends outside that record, no
   documented mechanism reserves the business obligation.
4. **Measurable added value?** In simulation: exactly one claim,
   conflict detection, UNKNOWN hold, verifiable receipts. In the
   real world: unmeasured. ROI is assumption-labelled, zero-benefit
   case first.
5. **Most potential user:** marketplace payout operators paying many
   sellers through more than one channel; then payroll/remittance.
6. **Still needed for product-market fit:** operator interviews with
   incident counts/costs, one shadow-mode pilot measuring duplicate
   attempts and UNKNOWN rate, willingness-to-pay evidence.

**Verdict: PARTIALLY VALIDATED** (problem mechanism + technical
differentiation) / **NOT VALIDATED** (operator demand, adoption,
willingness to pay). Market Fit score stays 5.5/10 until external
evidence exists. Before/after this round (27 Dec 2026): problem
evidence strengthened (SDP PENDING/direct-payment documentation,
AWS lost-response payment scenario, labelled SCF relevance signal,
extra paths G-J, computed ROI sensitivity) — evidence quality up,
score unchanged, because every added item is still public-source or
operator-run. Raising the score requires the external items in
point 6, not more of our own work. Strength: reproducible gap. Weakness: zero
operators. Missing: every demand-side number.

## ROI validation — every unmeasured number is an ASSUMPTION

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

### ROI engine v2 — four separate quantities (27 Dec 2026)

`calculateRoi()` (`src/internal/commercial.mjs`) never conflates: **exposure**
(gross duplicate value at risk), **expected loss** (exposure × editable
`duplicateLossProbability`, default 0.5), **realized loss**
(operator-observed only; `null` = NOT MEASURED, never derived, never
added to benefit), and **cost saving** (investigation cost × editable
`investigationReductionRate`). Expected benefit = expected loss ×
editable `preventionEffectiveness` + cost saving. `roiSensitivity()`
varies every editable assumption ×0.5/×1/×2 so the operator sees which
unmeasured input the verdict hinges on; the internal ROI model exposes the same inputs and sensitivity. All outputs remain ASSUMPTION
projections — pilot 0, no observed customer savings.

### Commercial hypotheses (merged 28 Dec 2026)

One outcome is sold: prevent duplicate payouts, reduce recovery cost,
prove settlement — non-custodial, complementing Stellar SDK,
Horizon/RPC, SDP, wallets, and signers. Blocked duplicate exposure is
never reported as confirmed savings. Pilot 0, customer 0,
willingness-to-pay unmeasured; every price below is a HYPOTHESIS to
test in a pilot (source of truth in code: `PRICING_TIERS` in
`src/internal/commercial.mjs`).

| Tier | Audience | Price hypothesis | Obligation limit/mo |
|---|---|---:|---:|
| Starter | Small operators | $99/mo | 5,000 |
| Growth | Marketplace/fintech | $499/mo | 50,000 |
| Enterprise | High-volume operators | $2,499/mo | Custom |

Unit economics are ASSUMPTION throughout (`unitEconomics()` /
`calculateRoi()` in `src/internal/commercial.mjs`): 5 / 25 / 100
Growth customers = MRR $2,495 / $12,475 / $49,900 at the $499
hypothesis, before infrastructure and support costs. At zero
duplicate and UNKNOWN rates the benefit and break-even price are
exactly $0. Enterprise controls that function today (REST
tenant/API-key auth fail-closed, RBAC viewer/operator/admin with
separation of duties, signed operator policy/approvals with replay
registry, evidence-retention floors for unresolved/legal-hold
records, HMAC-signed webhooks with replay window, PostgreSQL
multi-instance coordination, JSON/CSV audit exports, evidence
passport) are implementation detail inside PROTECT/RECOVER/VERIFY,
not separate products. Not claimed: SSO/SAML, SCIM, compliance
certification, production HA, SLA, customer, pilot, or
willingness-to-pay. Cryptographic integrity is not legal or
regulatory compliance certification; passport authenticity stays
AUTHENTICITY_UNVERIFIED without a pinned issuer signature.
