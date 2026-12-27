# Market-Fit Verdict — PARTIALLY VALIDATED problem, NOT VALIDATED demand

<!-- docs-consistency: v1
status: current
commit: 6a694c7
timestamp: 2026-12-27
reproduction: node scripts/operator-need-comparison.mjs
result: verdict from sources plus A-F test; pilot 0; pilot 0, independent reviewer 0
validation: operator-run
-->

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
