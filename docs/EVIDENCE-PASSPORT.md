# Evidence Passport — standard VERIFY receipt export format

The Evidence Passport is not a standalone product feature; it is
the standard export format for VERIFY receipts, so a settlement
record can be checked outside the original instance.

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node --test test/obligation-sdk.test.mjs && node scripts/demo-three-channels.mjs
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

Honesty rule: a passport is **not proof of settlement** by itself.
Offline verification reaches at most `RECEIPT_BOUND` — a decision
receipt binds a caller-asserted ledger reference, and
`settlementProven` stays `false`. Only
`verifyEvidencePassportOnLedger()` — fetching the transaction from
the configured Horizon origin and matching its operation to the
obligation — returns `LEDGER_VERIFIED` with
`settlementProven: true`. Simulation passports say `UNVERIFIED`.

## Verification levels (kept separate)

- **Integrity** — passport/obligation/receipt hashes and the receipt
  manifest (count, seqs, hashes, chain head/length) are consistent;
  missing or extra receipts are detected.
- **Authenticity** — `AUTHENTICITY_UNVERIFIED`: hashes do not prove
  the source was trusted (no issuer signature / trust anchor in
  v1); pin the chain head outside operator control for that.
- **Settlement `RECEIPT_BOUND`** — a decision receipt carries the
  same ledger reference and the obligation is `CONFIRMED`, so
  editing JSON (even recomputing the passport hash) cannot raise
  the status. The ledger itself was not consulted.
- **Settlement `LEDGER_VERIFIED`** — only via
  `verifyEvidencePassportOnLedger()`: the reference and operation
  were fetched from the configured Horizon origin (official SDF
  Horizon for the obligation network unless `baseUrl`/`fetchFn`
  override it — that override is the caller's trust-anchor
  decision) and matched sender/destination/asset/amount/memo.
  Redacted passports cannot reach this level (parties are hashed).

Standalone check without any Praesidium instance:
`npm run verify:passport -- passport.json`.
