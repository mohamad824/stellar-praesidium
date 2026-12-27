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
