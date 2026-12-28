# Why Praesidium — one scenario, not a diagram

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: 9badada
timestamp: 2026-12-27T05:46:00+07:00
reproduction: node scripts/why-praesidium.mjs && npm test && node scripts/docs-consistency.mjs
result: synchronized to anchor 9badada; JS 726 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

Question: why does a marketplace operator need Praesidium if they
already use the Stellar SDK, Horizon, and SDP?

Answer, proven by one reproducible scenario (`node scripts/why-praesidium.mjs`,
offline, deterministic): a marketplace pays seller-1048; the submission
response times out; nobody knows whether the seller was paid.

| Moment | SDK + Horizon + SDP alone | + Praesidium |
|---|---|---|
| Timeout, then retry | SDK builds a **second valid** unsigned payment for the same payout; Horizon answers only by hash, and the hash was lost — inconclusive. Seller may be paid twice. | Payout was reserved once under its reference before signing; retry through another channel is **blocked before signing**. |
| Outcome uncertain | Operator judgement call; nothing forbids the blind resend. | **UNKNOWN held** — no reissue path; unavailable evidence proves nothing, never becomes PASS. |
| Investigate + prove | Raw ledger data an auditor must interpret and bind by hand. | Ledger evidence **bound to the reservation** resolves UNKNOWN exactly once; sealed receipt verifies, tampered copy rejected. Reissues: 0. |

Honest labels: **LOCAL SIMULATION**. The baseline arm is modelled from
documented SDK/Horizon/SDP capabilities — SDP itself is not run, and
SDP does track its own disbursements inside one tenant; the proven gap
is the retry outside that one record (second batch, wallet, or channel)
after an uncertain outcome. The Praesidium arm runs the real production
engines (`src/engines/guard.mjs`, `src/recovery-machine.mjs`,
`src/ledger-settlement.mjs`, `src/evidence-receipt.mjs`) with a
deterministic Horizon fixture through the production fetch seam; the
fixture hash is not a real transaction. Nothing is signed, submitted,
or settled on any network. Real testnet counterparts (operator-run,
referenced, not contacted): `docs/TESTNET-EVIDENCE-10.json`, SDP 7.2.0
disbursement ledger 6434451, x402 settle ledger 6443840.

SDK sends, Horizon records, SDP disburses — none reserves the payout
across channels or forbids the blind retry after a timeout. Praesidium
adds exactly that assurance layer, without custody, keys, signing, or
submission. Pilot 0, independent reviewer 0, no security audit yet,
willingness-to-pay not measured; not production-ready, shared
PostgreSQL is not proof of production HA.

## The concrete gap, tool by tool

| Tool | Already solves | Concrete moment it does not solve | Praesidium fills |
|---|---|---|---|
| Stellar SDK | Builds/signs/submits a correct transaction; sequence numbers stop replay of the *same* transaction | A retry is a **new** valid transaction; the SDK has no memory of the business reference | Reserves the payout once under its reference before signing; second build blocked pre-signature |
| Horizon | Authoritative ledger reads by hash/account/operation | Read-only, hash-first; after a timeout the hash may be lost; it cannot reserve, block, or forbid a resend | Investigates evidence bound to the reserved intent; UNKNOWN held, missing evidence never becomes PASS |
| SDP | Bulk disbursement with its own records inside one tenant | Retry escaping that one record — second batch, manual wallet, another channel after an uncertain outcome | Cross-channel reservation keyed to the reference; blind resend forbidden outside SDP's own records too |
| Wallet / signer | Key custody and signing what is presented | Signs a duplicate as happily as the original; sees a transaction, not the business fact | Only a fingerprint-bound unsigned transaction that passed the duplicate gate reaches the signer; Praesidium holds no keys |

Judge-facing version with a step-through incident: `compare.html#gap`
and `compare.html#tryit`; the 30-second plain-language case is on
`judge.html` ("One seller, one timeout"). Baseline behaviour is
modelled from documented capabilities — SDP itself is not run in the
scenario and its in-tenant tracking is credited. Pilot 0, independent
reviewer 0, no security audit yet.
