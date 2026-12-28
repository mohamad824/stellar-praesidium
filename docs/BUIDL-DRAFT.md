# BUIDL submission draft — Stellar Praesidium (NOT submitted)

<!-- docs-consistency: v1
status: current
commit: b108f3d
timestamp: 2026-12-28T17:46:00+07:00
reproduction: npm run demo:60
result: submission draft prepared for owner review; BUIDL not submitted, video held, pilot 0
validation: operator-run
-->

**Status: DRAFT ONLY.** Prepared 28 Dec 2026 so the final submission
is a review-and-approve step, not a writing task under deadline
pressure. Nothing here has been submitted; the demo video is held
pending the owner's explicit release. Deadline: 30 Dec 2026
03:00 WIB. Freeze every number below against the final anchor
commit at submit time — do not submit stale counts.

## Project name

Stellar Praesidium — Never Lose Track of a Stellar Payout

## One-line description

Non-custodial payment assurance for Stellar payout operators:
prevent duplicate execution of the same obligation through its gate across channels, recover UNKNOWN outcomes
without blind resend, and verify settlement with ledger evidence.
PROTECT → RECOVER → VERIFY.

## Problem

A marketplace/batch operator owes many sellers. The same payout can
arrive through an API, a worker retry, a recovery process, a second
app instance, or a manual re-send — Stellar sees each attempt as a
new, valid transaction, so retries can pay twice. Worse, when a
submission response is lost the outcome is UNKNOWN: retrying can
double-pay, waiting strands the seller, and neither side can prove
what happened. The SDK builds transactions, Horizon reads by hash,
SDP tracks its own tenant record (credited: `external_payment_id` +
status incl. PENDING), wallets sign what they are given. None of
them reserves one business obligation across channels or forbids
the blind retry.

## Solution

One business obligation (`tenantId + businessReference`, bound to
sender/destination/asset+issuer/amount-in-stroops/network/memo
type+value) gets at most one execution permission per tenant +
obligation, whichever channel presents the same stable business
reference through the gate against the same shared store: first attempt ALLOW, repeats DUPLICATE before signing,
changed terms CONFLICT for human review, uncertain outcome UNKNOWN
held fail-closed until ledger evidence resolves it, settlement
VERIFIED only from matching ledger evidence. Every decision seals
a hash-chained receipt anyone can re-verify. Praesidium never
holds keys, never signs, never submits, never custodies — it
complements SDK/Horizon/RPC/SDP/wallets/signers and replaces none.

**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.

## Innovation

Cross-Channel Payment Intent Protection: identity is the business
obligation, not the channel, request id, or transaction hash.
Plus: proof-carrying decisions (hash-chained receipts, tamper
rejected in the browser demo), evidence levels that never upgrade
caller-asserted data to proven settlement (RECEIPT_BOUND vs
LEDGER_VERIFIED vs AUTHENTICITY_UNVERIFIED), memo type+value bound
end to end (an ID-memo payout reissued as text settles but never
credits — closed and regression-tested), and Shadow Replay: an
operator replays their own payout CSV locally in the browser
(±1 minute target, no upload/account/integration) to see duplicate
exposure before integrating anything.

## Working product / demo

- Live demo: https://mohamad824.github.io/stellar-praesidium/
  (guided demo + press-the-channels panel run the production
  engine in the browser; payment simulated and labelled, engine
  and receipts real).
- Dashboard: https://mohamad824.github.io/stellar-praesidium/dashboard.html
  (Overview / Protect / Recover / Verify).
- Judge page: https://mohamad824.github.io/stellar-praesidium/judge.html
- Repo: https://github.com/mohamad824/stellar-praesidium
- Reproduce: `npm run demo:60`, `npm run demo:channels`,
  `npm run validate`, `./verify.sh` (clean-clone reviewer path).
- Recorded Stellar testnet evidence (operator-run, separate 1 XLM
  payment settled once in that recorded run): ledger 6483203, three channels, one
  ALLOW, duplicates refused before signing.
- SDP reference adapter tested against a real local SDP 7.2.0
  deployment (operator-run, not a third-party tenant, not a
  partnership claim).

## Market (honest)

Primary segment: marketplace payout operators; reachable first
conversation: SDP/anchor batch disbursement operators already on
Stellar. Validation beachhead ≠ paid beachhead (table in
`docs/MARKET-FIT.md`). SDP volume $4.2M YTD +50% QoQ (SDF Q3 2025)
proves the workflow exists, not operator pain. **Pilot 0, customer
0, independent reviewer 0, security audit 0, willingness-to-pay
unmeasured.** Introductory outreach sent 25 Dec 2026; a
shadow-replay follow-up was sent 28 Dec 2026 to 8 operators;
Palremit replied 'No' on 28 Dec 2026 at 16:01; pilot 0. Price is a single untested
hypothesis ($299/mo, ASSUMPTION); blocked exposure is never
reported as savings. Not production-ready; production HA unproven.

## Tech

JavaScript engine runs the product (browser/SDK/CLI/REST/MCP);
Rust kernel is the decision specification/referee bound by parity
+ differential + property tests (never called at runtime).
PostgreSQL shared store for multi-instance claims (advisory lock,
unique tenant+business reference, obligation+claim+receipt in one
transaction); file store single-host; memory single-process.
Fail-closed everywhere: UNKNOWN is never FAILED or safe-to-retry
without proof. Test counts and anchor: freeze from README at
submit time.

## Video script (72 seconds, held — do not upload without owner release)

1. 0–10s Problem: one seller payout, three channels, one timeout —
   "did we pay twice?"
2. 10–30s PROTECT: press API / worker retry / manual resend in any
   order — one ALLOW, two DUPLICATE, changed amount CONFLICT.
3. 30–50s RECOVER: lose the response — UNKNOWN held, retry blocked,
   never a blind resend.
4. 50–65s VERIFY: bound ledger evidence settles the obligation in the demo; receipt
   chain verifies; tampered copy rejected. Recorded testnet
   evidence (ledger 6483203) shown separately and labelled.
5. 65–72s Honest close: non-custodial, complements SDP/SDK/Horizon;
   pilot 0 — shadow replay your own CSV in about a minute.

Shot list: dashboard guided demo → try-it panel → verify section →
evidence page. Captions on; SIMULATION / REAL TESTNET labels
visible in frame; no claim spoken that the screen does not show.

## Screenshot shortlist

- `docs/ux/simplified-dashboard-1280.png` (one dashboard, 3 pillars)
- `docs/ux/engine-demo-1280.png` (real engine, any-order channels)
- `docs/ux/shadow-replay-1280.png` (operator CSV replay)
- `docs/ux/attack-the-gate-1280.png` (adversarial checks)

## Submit checklist (owner approval required for each)

- [ ] Owner releases the video; upload; verify public link.
- [ ] Freeze numbers (JS/Rust counts, anchor, ledger, outreach)
      against final commit; re-run `npm run validate` + docs gate.
- [ ] Preview exact BUIDL fields to owner; explicit confirmation.
- [ ] Submit once before 30 Dec 2026 03:00 WIB; record BUIDL URL.
- [ ] Verify submitted page renders links/demo correctly.
