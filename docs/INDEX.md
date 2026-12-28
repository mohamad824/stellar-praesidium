# Documentation Index — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: dfcf68b
timestamp: 2026-12-28T15:25:00+07:00
reproduction: node scripts/docs-consistency.mjs
result: documentation navigation index at anchor dfcf68b; JS 789 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Consolidated 27 Dec 2026: 186 dated/duplicate reports were removed
(git history retains them). Reduced further 28 Dec 2026: market, commercial, innovation, onboarding, and
pilot documents each merged into one authoritative document;
benchmark/x402/Soroban and old experiment reports archived in
[archive/](archive/README.md) as historical evidence; unused
documents deleted. Workflow everywhere: **PROTECT → RECOVER →
VERIFY** (three pillars; checking a payment is valid is the first part of PROTECT). Recent updates: [../CHANGELOG.md](../CHANGELOG.md).

### One judge reading path — seven documents (plain language, in this order)

Identical to the reading path in [../README.md](../README.md); if the two ever disagree, the docs-consistency tests fail.

1. [../README.md](../README.md) — what it is, the problem, the demo.
2. [JUDGE-GUIDE.md](JUDGE-GUIDE.md) — the whole product in 60 seconds.
3. [../QUICKSTART.md](../QUICKSTART.md) — run it yourself.
4. [../DEMO.md](../DEMO.md) — the one demo story.
5. [MARKET-FIT.md](MARKET-FIT.md) — who needs it, honest status (pilot 0); need evidence, verdict, commercial hypotheses.
6. [PILOT-KIT.md](PILOT-KIT.md) — the one pilot package.
7. [OPERATOR.md](OPERATOR.md) — operator journey and onboarding.

### Technical — 6 documents (developer reference)

1. [../ARCHITECTURE.md](../ARCHITECTURE.md) — architecture in one page.
2. [TECHNICAL-REFERENCE.md](TECHNICAL-REFERENCE.md) — full technical record.
3. [INNOVATION-DIFFERENTIATION.md](INNOVATION-DIFFERENTIATION.md) — cross-channel intent protection and its hardening evidence.
4. [../INTEGRATION.md](../INTEGRATION.md) — integrate beside SDK/Horizon/RPC/SDP/wallet/signer.
5. [INTERFACES.md](INTERFACES.md) — API/CLI/MCP interfaces.
6. [SDP-INTEGRATION.md](SDP-INTEGRATION.md) — minimal SDP compatibility example (not a new payment system).

### Evidence and security — reference, not required reading

Retained, never deleted: [../SECURITY.md](../SECURITY.md) ·
[../CLAIMS.md](../CLAIMS.md) · [../TEST-RESULTS.md](../TEST-RESULTS.md) ·
[PROOF-MATRIX.md](PROOF-MATRIX.md) ·
[INDEPENDENT-VALIDATION.md](INDEPENDENT-VALIDATION.md) ·
[../THREAT-MODEL.md](../THREAT-MODEL.md) ·
[../LIMITATIONS.md](../LIMITATIONS.md) ·
[EVIDENCE-PASSPORT.md](EVIDENCE-PASSPORT.md) (standard VERIFY receipt
export format) · [EVIDENCE-PROVENANCE.md](EVIDENCE-PROVENANCE.md) ·
[RECEIPT-VERIFICATION.md](RECEIPT-VERIFICATION.md) ·
[REVIEWER-RESULT-TEMPLATE.md](REVIEWER-RESULT-TEMPLATE.md) ·
[STELLAR-END-TO-END-REPORT.md](STELLAR-END-TO-END-REPORT.md) ·
[TESTNET-DEPLOYMENT.md](TESTNET-DEPLOYMENT.md) ·
[PAYMENT-OBLIGATION-STANDARD.md](PAYMENT-OBLIGATION-STANDARD.md) ·
[INTEROPERABILITY.md](INTEROPERABILITY.md) · [SCRIPTS.md](SCRIPTS.md) ·
[TOOLS.md](TOOLS.md) · raw evidence JSON in this directory ·
manifest `EVIDENCE-MANIFEST.json`
(`node scripts/evidence-manifest.mjs --verify`).

### Archive — historical evidence only

[archive/README.md](archive/README.md): benchmarks, x402 live
testnet record, Soroban anchor record, necessity/market experiment
reports, SDP live deployment record, and the 27 Dec 2026 pruning
audit ([archive/REMOVAL-REPORT.md](archive/REMOVAL-REPORT.md) /
[archive/RETAINED-CORE.md](archive/RETAINED-CORE.md)). Archived items are not
active product features and not headline claims.

### Feature classification (authoritative)

CORE = cross-channel intent, UNKNOWN recovery,
settlement verification, receipts (PROTECT/RECOVER/VERIFY), including batch
safety, evidence timeline, reconciliation, exception queue, and
audit export inside the pillars. SUPPORTING (implementation details
inside the pillars, never separate product modules) = Rust–JS parity
as internal testing only, PostgreSQL atomic coordination, signed
policy/authorization as an internal PROTECT security mechanism,
Horizon fallback as a RECOVER/VERIFY implementation detail, Evidence
Passport as the standard VERIFY receipt export format, SDP adapter
as a minimal compatibility example. DEPRECATED/ARCHIVED (removed
from UI, public API, and npm scripts; evidence in `archive/`) =
x402, Soroban anchor, marketplace analytics, ROI calculator,
benchmarks, MPP mapping, autopilot, auto-failover. REDUNDANT =
merged or deleted 28 Dec 2026: duplicate market/commercial/
innovation/onboarding/pilot documents (one authoritative document
each now). Local reservation
is not network-wide exactly-once. Pilot operators 0.

### One authoritative source per topic

| Topic | Authoritative source |
|---|---|
| Product positioning | ../README.md |
| Judge explanation | JUDGE-GUIDE.md |
| Market fit, need, verdict, commercial hypotheses | MARKET-FIT.md |
| Innovation and hardening | INNOVATION-DIFFERENTIATION.md |
| Operator, onboarding, adoption | OPERATOR.md |
| Pilot (kit/evaluation/shadow/metrics/interview) | PILOT-KIT.md |
| Technical architecture | ../ARCHITECTURE.md + TECHNICAL-REFERENCE.md |
| Security | ../SECURITY.md |
| Test evidence / counts | PROOF-MATRIX.md + ../TEST-RESULTS.md |
| Claims and limits | ../CLAIMS.md |
| Historical evidence | archive/README.md |

If two documents disagree, the authoritative source wins and the
docs-consistency gate fails until they agree.
