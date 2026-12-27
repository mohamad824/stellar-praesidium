# Documentation Index — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: e7722a8
timestamp: 2026-12-27
reproduction: node scripts/docs-consistency.mjs
result: documentation navigation index at anchor e7722a8; JS 713 pass / 0 fail / 34 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

Consolidated 27 Dec 2026: 186 dated/duplicate reports were removed
(git history retains them). What remains is the essential set, the
technical reference, and the evidence that proves current claims.
Workflow everywhere: **VALIDATE → PROTECT → RECOVER → VERIFY**
(four steps, three pillars; VALIDATE is step 1 inside PROTECT, not a
fourth pillar).

### Layer 1 — Essential: judge and new user (5 minutes, plain language)

Read only these five:

1. [../README.md](../README.md) — what it is, the problem, the demo.
2. [JUDGE-GUIDE.md](JUDGE-GUIDE.md) — the whole product in 60 seconds.
3. [../QUICKSTART.md](../QUICKSTART.md) — run it yourself.
4. [PROOF-MATRIX.md](PROOF-MATRIX.md) — every claim, test, limitation.
5. [MARKET-FIT.md](MARKET-FIT.md) — who needs it, honest status (pilot 0).

Optional, still plain language: [../compare.html](../compare.html)
(interactive comparison, SIMULATION) · [../start.html](../start.html) ·
[../SECURITY.md](../SECURITY.md) · [../CLAIMS.md](../CLAIMS.md).

### Layer 2 — Technical reference: developer / operator (one source per topic)

- Architecture: [../ARCHITECTURE.md](../ARCHITECTURE.md) · full record [TECHNICAL-REFERENCE.md](TECHNICAL-REFERENCE.md)
- Security: [../SECURITY.md](../SECURITY.md) · [../THREAT-MODEL.md](../THREAT-MODEL.md) · [../LIMITATIONS.md](../LIMITATIONS.md)
- Integration: [../INTEGRATION.md](../INTEGRATION.md) · [INTERFACES.md](INTERFACES.md) · [SDP-INTEGRATION.md](SDP-INTEGRATION.md)
- Operate: [OPERATOR.md](OPERATOR.md) · [TESTNET-DEPLOYMENT.md](TESTNET-DEPLOYMENT.md) · [SCRIPTS.md](SCRIPTS.md) · [TOOLS.md](TOOLS.md)
- Ecosystem layer: [PAYMENT-OBLIGATION-STANDARD.md](PAYMENT-OBLIGATION-STANDARD.md) · [INTEROPERABILITY.md](INTEROPERABILITY.md) · [EVIDENCE-PASSPORT.md](EVIDENCE-PASSPORT.md) · [ECOSYSTEM-GAP.md](ECOSYSTEM-GAP.md) · [NECESSITY-EXPERIMENT.md](NECESSITY-EXPERIMENT.md) · [DEVELOPER-ADOPTION.md](DEVELOPER-ADOPTION.md)
- Innovation: [INNOVATION-DIFFERENTIATION.md](INNOVATION-DIFFERENTIATION.md) · [INNOVATION-HARDENING.md](INNOVATION-HARDENING.md) · [WHY-PRAESIDIUM-SCENARIO.md](WHY-PRAESIDIUM-SCENARIO.md)
- Feature classification (pruning audit 27 Dec 2026, authoritative):
  CORE = cross-channel intent, UNKNOWN recovery, settlement verification, receipts (PROTECT/RECOVER/VERIFY).
  SUPPORTING (implementation details inside the pillars, never
  separate product modules or marketing features) = Rust–JS parity
  as internal testing only,
  PostgreSQL atomic coordination, signed policy/authorization as an
  internal PROTECT security mechanism, Horizon fallback as a
  RECOVER/VERIFY implementation detail, Evidence Passport as the
  standard VERIFY receipt export format, SDP adapter as a minimal
  compatibility integration example (not a new payment system). DEPRECATED/ARCHIVED (removed from UI, public API and npm scripts;
  evidence retained in-repo) = x402, Soroban anchor, marketplace
  analytics, ROI calculator, benchmarks, MPP mapping, autopilot,
  auto-failover demos. See REMOVAL-REPORT.md / RETAINED-CORE.md.
  REDUNDANT = removed in pruning: duplicate quickstart pointer
  (`docs/QUICKSTART.md`, root QUICKSTART.md is the one source), stub
  `DEPLOYMENT.md` (content lives in OPERATOR/TESTNET-DEPLOYMENT), and
  duplicate npm aliases (`validate:judge`, `bench:v2`, `outcomes`).
  Local reservation is not network-wide exactly-once. Pilot
  operators 0.
  Deprecated items are archived evidence, never headline claims.

### Layer 3 — Evidence: examination, not required reading

- Claims and counts: [PROOF-MATRIX.md](PROOF-MATRIX.md) · [../TEST-RESULTS.md](../TEST-RESULTS.md) · [BENCHMARKS.md](BENCHMARKS.md)
- Provenance: [EVIDENCE-PROVENANCE.md](EVIDENCE-PROVENANCE.md) · manifest `EVIDENCE-MANIFEST.json` (`node scripts/evidence-manifest.mjs --verify`) · raw evidence JSON in this directory
- Independent validation status: [INDEPENDENT-VALIDATION.md](INDEPENDENT-VALIDATION.md) · [REVIEWER-RESULT-TEMPLATE.md](REVIEWER-RESULT-TEMPLATE.md) · [RECEIPT-VERIFICATION.md](RECEIPT-VERIFICATION.md)
- Testnet: [STELLAR-END-TO-END-REPORT.md](STELLAR-END-TO-END-REPORT.md) · [SDP-LIVE-DEPLOYMENT-20261225.md](SDP-LIVE-DEPLOYMENT-20261225.md)
- Market need: [MARKET-NEED-EVIDENCE.md](MARKET-NEED-EVIDENCE.md) · [OPERATOR-NEED-VALIDATION.md](OPERATOR-NEED-VALIDATION.md) · [CROSS-CHANNEL-PROBLEM-EVIDENCE.md](CROSS-CHANNEL-PROBLEM-EVIDENCE.md) · [MARKET-FIT-VERDICT.md](MARKET-FIT-VERDICT.md) · [ROI-VALIDATION.md](ROI-VALIDATION.md)
- Commercial hypotheses and deprecated integrations (x402, Soroban, analytics): archived evidence in this directory, not product surfaces; see REMOVAL-REPORT.md.
- Pilot package (not yet run with an external operator): [SHADOW-PILOT-PACKAGE.md](SHADOW-PILOT-PACKAGE.md) · [PILOT-KIT.md](PILOT-KIT.md) · [PILOT-EVALUATION-PLAN.md](PILOT-EVALUATION-PLAN.md) · [OPERATOR-INTERVIEW-KIT.md](OPERATOR-INTERVIEW-KIT.md)

### One authoritative source per topic (redundancy rule)

| Topic | Authoritative source | Everything else |
|---|---|---|
| Product positioning | ../README.md | Summaries link here, never restate differently |
| Judge explanation | JUDGE-GUIDE.md | Other pages link, not repeat |
| Technical architecture | ../ARCHITECTURE.md + TECHNICAL-REFERENCE.md | Reports cite it |
| Security | ../SECURITY.md | Dated audits removed; git history retains them |
| Test evidence / counts | PROOF-MATRIX.md + ../TEST-RESULTS.md | Raw JSON in this directory |
| Market fit | MARKET-FIT.md (+ MARKET-NEED-EVIDENCE.md sources) | Verdict in MARKET-FIT-VERDICT.md |
| Claims and limits | ../CLAIMS.md | Reports cite it |
| Core vs optional classification | INDEX.md (this file) | README summarises, never reclassifies |

If two documents disagree, the authoritative source wins and the
docs-consistency gate fails until they agree.
