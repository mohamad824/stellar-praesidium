# Customer Onboarding

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


1. Run the 60-second demo; confirm Protect → Recover → Evidence.
2. Integrate the SDK beside the existing signer; Praesidium never holds
   keys or submits. 3. Register obligations with tenant + business
   reference. 4. Route API, worker, and manual retries through
   `authorizeAttempt`. 5. Work the UNKNOWN queue from ledger evidence.
6. Export the audit report and verify receipts offline.
Checklist: PostgreSQL for multi-instance, policy profile chosen,
retention set, webhook receiver authenticated, pilot metrics agreed.
