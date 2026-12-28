# Operator Need Validation — evidence, not assumption

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: 6a694c7
timestamp: 2026-12-27
reproduction: node scripts/operator-need-comparison.mjs
result: operator-need A-F comparison; demand NOT VALIDATED; pilot 0, independent reviewer 0
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

**Status: NOT VALIDATED.** Pilot operators 0, completed interviews 0,
willingness-to-pay unmeasured. This package tests whether the problem
exists; it does not claim any operator wants Praesidium.

## Sources (accessed 27 Dec 2026)

| Source | Published | Finding | Proves | Does not prove |
|---|---|---|---|---|
| SDF Q3 2025 report https://stellar.org/blog/foundation-news/q3-2025-quarterly-report | Q3 2025 | SDP partners processed $4.2M YTD, +50% QoQ | bulk Stellar payouts exist and grow | duplicate/UNKNOWN pain, demand |
| Stellar SDP disbursements docs https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/api-reference/disbursements | updated 24 Nov 2026 | SDP creates/tracks disbursement groups; instruction upload is idempotent; unique disbursement name per org | SDP tracks its own tenant disbursements | protection for retries outside that record |
| Stellar Horizon error handling https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/error-handling | current docs | 504 timeout leaves status to client polling by hash; 404 until included | UNKNOWN outcomes are a documented client responsibility | how often operators hit them |
| Stellar Horizon timeout https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/http-status-codes/horizon-specific/timeout | updated 22 Oct 2026 | resubmit the SAME transaction/sequence, or raise fee | protocol replay protection is per-transaction | a second, different transaction for the same obligation is stopped |
| APQC measure 105905 https://www.apqc.org/resources/benchmarking/open-standards-benchmarking/measures/percentage-total-annual-number | rolling benchmark | median 1.5% of disbursements duplicate or erroneous (n=2,386, by count) | duplicate/erroneous disbursement is a measured AP error class | Stellar or marketplace rate; dollars lost |
| SDP Payments admin guide https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/admin-guide/user-interface/payments | updated 5 Nov 2026 | SDP payment PENDING may or may not have been submitted; FAILED can be retried; direct payments exist outside a disbursement | uncertain/pending states and an out-of-disbursement channel are documented SDP realities | that any operator double-paid through them |
| AWS Powertools idempotency https://docs.aws.amazon.com/powertools/typescript/2.8.0/utilities/idempotency/ | current docs | payment scenario: function succeeds, response lost, retry must not charge twice; key = payload subset, time-windowed record | lost-response duplicate charge is a documented mainstream payment hazard with a key-scoped fix | Stellar operator frequency or demand for a separate layer |
| Stripe idempotent requests https://docs.stripe.com/api/idempotent_requests?lang=node | current docs | same key replays saved response; different parameters error; keys pruned after 24h (v1) | standard idempotency is key-scoped | a retry minting a new key is recognised as the same obligation |

Ecosystem signal (weak, labelled): public Stellar Community Fund
proposals independently budget for cross-rail idempotency,
ambiguous-outcome reconciliation, and duplicate-payment prevention
in payout systems (accessed 27 Dec 2026:
https://communityfund.stellar.org/submissions/recFOC85dbx64QWyl ,
https://communityfund.stellar.org/submissions/recLgWXAbXzzi08iq ).
Proposals are builders stating intent, not operators reporting pain
or buying anything; counted as relevance signal only, never demand.

Classification: documented problem = timeout/UNKNOWN handling and
per-transaction (not per-obligation) replay protection. Directly
experienced by a named operator = **none recorded**. Untested
assumption = marketplace operators lose money this way often enough
to adopt/pay. Transaction failures are never counted here as
duplicate payouts.

Falsifier: if named marketplace payout operators show their existing
single-record workflow already reserves each business obligation
across every retry channel, or measured duplicate/UNKNOWN incident
cost is near zero, the need claim fails and Market Fit stays 5.5
or drops. Pilot operators 0; demand NOT VALIDATED.
