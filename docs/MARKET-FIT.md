# Market Fit — need evidence, verdict, and commercial hypotheses (honest)

<!-- docs-consistency: v1
status: current
commit: c2730c3
timestamp: 2026-12-28T15:25:00+07:00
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

Zero-benefit case first: at a 0% incident rate the avoided cost and
the break-even price are exactly **$0** — if duplicates and UNKNOWN
outcomes never happen to an operator, Praesidium is worth nothing to
them, and this model says so before any positive number.

| Input | Low | Base | High | Status |
|---|---:|---:|---:|---|
| Payouts/month | 20,000 | 20,000 | 20,000 | ASSUMPTION (mid-size operator) |
| Duplicate/UNKNOWN incident rate | 0.02% (4/mo) | 0.1% (20/mo) | 0.3% (60/mo) | ASSUMPTION (unmeasured) |
| Cost per incident (support + manual reconciliation + expected unrecovered duplicate share) | $30 | $75 | $150 | ASSUMPTION (unmeasured) |
| Avoidable fraction with PROTECT/RECOVER | 70% | 70% | 70% | ASSUMPTION (pilot measures it) |
| **Monthly avoided cost** | **$84** | **$1,050** | **$6,300** | computed from assumptions |
| Annual avoided cost | $1,008 | $12,600 | $75,600 | computed from assumptions |
| Price hypothesis (single, untested) | $299/mo | $299/mo | $299/mo | ASSUMPTION (untested) |
| Avoided ÷ price | 0.28× (loses money) | 3.5× | 21× | computed from assumptions |

This is the **only** ROI model on the judge surface. An earlier
second model with different inputs (and a much larger high case)
was removed 28 Dec 2026 because two colliding models read as
cherry-picking; the second calculator script was deleted the same
day, so no second model remains in the repository.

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

### 2. Footnote, not evidence: the AP error class exists elsewhere

- Adjacent benchmark only: APQC Open Standards Benchmarking puts the
  **median organization at 1.5% of disbursements duplicate or
  erroneous** (top performers ≈0.8%, bottom performers ≈2.0%).
  This is conventional accounts payable. It is **not** a Stellar
  rate, **not** marketplace-payout pain evidence, and no number in
  the ROI model above is derived from it. It is kept only to show
  the error class is real in operations generally.
- Sources (secondary reporting of APQC, labelled as such):
  https://ramp.com/blog/accounts-payable/accounts-payable-error-reduction
  and https://www.corpay.com/resources/blog/duplicate-payment
  (both accessed 26 Dec 2026; APQC's own benchmark is paywalled).
- Does not prove: anything about Stellar, marketplace seller
  payouts, or Praesidium savings. Treat it as a footnote.

### 3. Payout-class failures are visible on Stellar mainnet

- Observation (weak label, stated plainly): **94–205 payout-class
  failures per 5,000-transaction mainnet window** in a short
  operator-run scan 23–25 Dec 2026 (trading-bot failures excluded).
  The denominator is **all** transactions in the window, not payout
  transactions, so this is a count in a short window — **not a
  failure rate**, and not a duplicate/UNKNOWN rate.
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

## ROI engine quantities (code, not a second model)

`calculateRoi()` (`src/internal/commercial.mjs`) keeps four
quantities separate so they can never be conflated into a saving:
**exposure** (gross duplicate value at risk), **expected loss**
(exposure × editable probability), **realized loss**
(operator-observed only; `null` = NOT MEASURED, never derived), and
**cost saving** (investigation cost × editable reduction rate).
All outputs remain ASSUMPTION projections under the single model
above — pilot 0, no observed customer savings.

### Commercial hypothesis — one price, untested, no MRR table

One outcome would be sold: prevent duplicate execution of the same obligation through the gate (same tenant, stable reference, same shared store; not network-wide exactly-once), reduce
recovery cost, prove settlement — non-custodial, complementing
Stellar SDK, Horizon/RPC, SDP, wallets, and signers. Blocked
duplicate exposure is never reported as confirmed savings. Pilot 0,
customer 0, willingness-to-pay unmeasured.

The only price claim on this surface is the single hypothesis in
the ROI model above: **$299/mo (ASSUMPTION, untested)**. An earlier
tier table (Starter/Growth/Enterprise) and a 5/25/100-customer MRR
projection were removed 28 Dec 2026: with zero customers, MRR
arithmetic is fantasy, and an "Enterprise" tier implies a sales
motion that does not exist. If a pilot ever measures value, pricing
gets rebuilt from that measurement, not from a table.

### Beachhead: who could actually be reached first

Marketplace payout operators remain the primary segment and the
expansion story, but they are not the reachable first conversation:
none is named here as a prospect. The realistic first
design partner is a **batch disbursement operator already on
Stellar** — the SDP operator class the SDF itself names publicly
(partners including GIZ, UNDP, and the World Food Programme
processed the $4.2M above) — or a Stellar **anchor / batch sender**
running repeated disbursement batches. Those operators already
have the exact workflow (batch → retries → reconciliation), are
identifiable through the public Stellar ecosystem, and can run a
shadow-mode pilot beside SDP without moving custody or execution.

| | Validation beachhead (first conversation) | Paid beachhead (hypothesis) |
|---|---|---|
| Who | SDP/anchor batch operator already on Stellar | Marketplace payout operator with multi-channel retries |
| First user | Payout operations lead running batches | Payout operations / platform lead |
| Budget holder | Often programme/ops budget, may be zero for tooling — unmeasured | Payments/platform budget owner — unmeasured |
| What we ask | Shadow replay on their CSV (±1 min target), then shadow pilot | Paid pilot only after measured duplicate/UNKNOWN exposure |
| Expansion trigger | A second channel/retry path outside the SDP record, or a duplicate/UNKNOWN incident in shadow data | Measured avoided exposure + recovery time above the $299/mo hypothesis |

The $299/mo hypothesis is a marketplace SaaS price; it is **not**
claimed to fit humanitarian SDP operators on a free SDF platform.
Validation beachhead ≠ paid beachhead, and neither has produced a
pilot or a design-partner conversation yet.

Contact status, honestly: **introductory outreach sent 25 Dec 2026;
a shadow-replay follow-up was sent 28 Dec 2026 to 8 operators;
Palremit replied 'No' on 28 Dec 2026 at 16:01; pilot 0** — a
declining reply is not demand evidence, and no interview has
happened. GIZ/UNDP/WFP are named here only as public
evidence that SDP batch disbursement exists — not as prospects,
leads, or endorsements. The first step is one design-partner
conversation; the one reply recorded so far declined, so that
conversation has not happened yet.

### Alternatives and build-vs-buy — the baseline to beat

| Alternative | What it already does | What Praesidium must beat |
|---|---|---|
| **Build it yourself** (unique constraint + idempotency table in your own DB) | One claim per obligation inside your own system; roughly a day of engineering for the basic version (ASSUMPTION, operator-dependent) | This is the baseline. Praesidium only wins if cross-channel identity, CONFLICT detection, UNKNOWN policy, and verifiable receipts are worth more than maintaining that logic yourself — unproven until an operator compares them |
| **SDP built-in records** | Tracks disbursements inside one SDP tenant | The retry outside that record: second batch, manual wallet payment, another channel. Inside one tenant, SDP may already be enough — credited, not denied |
| **Hosted payout APIs** (category examples: Circle Payouts, Bridge) | Execute payouts as a hosted service | Adopting one means moving execution to that provider's model; Praesidium instead sits beside your existing SDP/wallet/signer. No feature claim is made about any named provider — the comparison is architectural, and it only matters to operators who will not move execution |
| **SDK + Horizon alone** | Build/submit transactions; read ledger truth by hash | Neither reserves a business obligation across channels nor forbids the blind retry after a timeout |

Honest read: for a single-system operator, build-it-yourself or
SDP alone is probably sufficient, and Praesidium should lose that
comparison. The wedge is only the multi-channel operator whose
retries escape any one record.

### Bottom-up sizing — small, and labelled ASSUMPTION

- ASSUMPTION: the reachable near-term pool is the Stellar batch
  disbursement / anchor operator class — order of **10–50
  operators**, not thousands. No count is measured; SDP's public
  partner volume ($4.2M YTD Q3 2025) shows the workflow exists at
  modest scale, which bounds early revenue accordingly.
- ASSUMPTION arithmetic at the single price hypothesis: even
  10 paying operators × $299/mo ≈ **$36k/year** — a small initial
  market by construction. 50 would be ≈$180k/year. These are
  multiplications of assumptions, not a forecast, and with pilot 0
  the measured value today is $0.
- The upside case, if any, is expansion from that beachhead into
  marketplace payout operators — also unmeasured. Anyone quoting a
  large TAM for this today would be inventing it.

Enterprise-style controls wired into product surfaces today (REST
tenant/API-key auth fail-closed, signed operator policy/approvals,
HMAC-signed webhooks, PostgreSQL multi-instance coordination, audit
exports, evidence passport) are implementation detail inside
PROTECT/RECOVER/VERIFY, not separate products and not a sales tier.
RBAC role checks and evidence-retention floors exist as tested
internal decision functions (`src/internal/enterprise.mjs`) that are
not yet wired into the REST/product surfaces — retention decides, it
does not yet enforce deletion. Not claimed: SSO/SAML, SCIM, compliance
certification, production HA, SLA, customer, pilot, or
willingness-to-pay. Cryptographic integrity is not legal or
regulatory compliance certification; passport authenticity stays
AUTHENTICITY_UNVERIFIED without a pinned issuer signature.

**Reading path 5/7** · Previous: [4. Demo](../DEMO.md) · Next: [6. Pilot kit](PILOT-KIT.md) · Full path: [INDEX.md](INDEX.md). Reference and archive documents are not required reading.
