# Why Praesidium — one scenario, not a diagram

<!-- docs-consistency: v1
status: current
commit: e314eea
timestamp: 2026-12-27T05:46:00+07:00
reproduction: npm run why:praesidium && npm test && node scripts/docs-consistency.mjs
result: synchronized to anchor e314eea; JS 622 pass / 0 fail / 31 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Question: why does a marketplace operator need Praesidium if they
already use the Stellar SDK, Horizon, and SDP?

Answer, proven by one reproducible scenario (`npm run why:praesidium`,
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
