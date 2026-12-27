# Evidence Passport — portable assurance record

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node --test test/obligation-sdk.test.mjs && npm run demo:ecosystem-90
result: passport export, standalone verification, tamper detection and redaction tested; pilot 0, no independent reviewer
validation: operator-run
-->

`client.exportPassport(id)` produces a self-contained package
(`praesidium/evidence-passport/v1`): obligation identity and terms,
policy version, every decision receipt for the obligation (channel
provenance included), settlement status with ledger reference when
verified, timestamps, and a passport hash over the whole package.

`verifyEvidencePassport(passport)` runs anywhere, without the
original instance: it recomputes the passport hash, the obligation
hash, and each receipt hash, and rejects receipts belonging to a
different obligation. Modification and missing required evidence are
detected. Redaction replaces payer/beneficiary with their SHA-256 and
clears the memo while keeping the package verifiable.

Honesty rule: a passport is **not proof of settlement** unless its
settlement status is `VERIFIED` with a ledger reference — and even
then the ledger, not the package, is the evidence. Simulation
passports say `UNVERIFIED`.

## Verification levels (kept separate)

- **Integrity** — passport/obligation/receipt hashes and the receipt
  manifest (count, seqs, hashes, chain head/length) are consistent;
  missing or extra receipts are detected.
- **Authenticity** — NOT proven by hashes. A valid hash does not
  prove the source was trusted; pin the chain head outside operator
  control for that.
- **Settlement** — `VERIFIED` requires a decision receipt carrying
  the same ledger reference and a `CONFIRMED` obligation, so editing
  JSON (even recomputing the passport hash) cannot raise the status.

Standalone check without any Praesidium instance:
`npm run verify:passport -- passport.json`.
