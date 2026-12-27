# Operator Need Validation — evidence, not assumption

<!-- docs-consistency: v1
status: current
commit: b1bf07b
timestamp: 2026-12-27
reproduction: npm run demo:operator-need
result: operator-need A-F comparison; demand NOT VALIDATED; pilot 0, independent reviewer 0
validation: operator-run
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
| Stripe idempotent requests https://docs.stripe.com/api/idempotent_requests?lang=node | current docs | same key replays saved response; different parameters error; keys pruned after 24h (v1) | standard idempotency is key-scoped | a retry minting a new key is recognised as the same obligation |

Classification: documented problem = timeout/UNKNOWN handling and
per-transaction (not per-obligation) replay protection. Directly
experienced by a named operator = **none recorded**. Untested
assumption = marketplace operators lose money this way often enough
to adopt/pay. Transaction failures are never counted here as
duplicate payouts.
