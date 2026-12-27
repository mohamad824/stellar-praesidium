# Competition-Grade Final — honest scorecard

<!-- docs-consistency: v1
status: current
commit: 8e58093
timestamp: 2026-12-27T00:00:00Z
reproduction: npm run demo:ae && npm run proof && npm run validate
result: competition-grade final; JS 662 pass / 0 fail / 32 skipped operator-run; pilot 0, independent reviewer 0
validation: operator-run
-->

Target was 9.5/10. The evidence does not justify 9.5 today, so this
report does not award it. Praesidium protects marketplace payouts on
Stellar from duplicate payments and uncertain settlement outcomes:
**PROTECT** (VALIDATE first) → **RECOVER** → **VERIFY**, workflow
VALIDATE → PROTECT → RECOVER → VERIFY. It complements SDK, Horizon/RPC,
SDP, wallets, and signers; it holds no keys and never signs or submits.

## Demo A–E (one command)

`npm run demo:ae` (add `-- --json`): A safe payment, B duplicate
blocked, C UNKNOWN held without blind resend, D settlement proof,
E tampered evidence rejected. Each scenario prints problem, decision,
plain-language explanation, technical result, and checkable evidence.
Label: LOCAL SIMULATION, real production engines, offline fixtures.
Recorded REAL TESTNET evidence is referenced separately
(`docs/TESTNET-EVIDENCE-10.json`, SDP ledger 6434451, x402 ledger
6443840) and is not contacted by the demo.

Measured locally 27 Dec 2026 (operator-run, this VM, not an SLO):
baseline `npm run proof` 2.642s wall, `npm run judge:path` 1.591s
wall; new `demo:ae` 1.198s wall, 82–88ms engine time, 5/5 PASS.
No performance claim beyond these recorded runs.

## Market-fit evidence hierarchy

| Level | Evidence | Status |
|---|---|---|
| A. Verified official ecosystem | SDP volume $4.2M YTD +50% QoQ (SDF Q3 2025) | Present; proves bulk payout growth, not operator pain |
| B. Public industry | APQC median 1.5% duplicate-or-erroneous disbursements (secondary reporting) | Present; conventional AP class, not a Stellar rate |
| C. Reproducible technical | `npm run why:praesidium`, `npm run proof`, `npm run demo:ae`; 94–205 payout-class failures/5,000 mainnet tx scan | Present; simulation/scan labelled, baseline modelled, SDP not run in scenario |
| D. Operator interviews | Discovery package ready | 0 completed |
| E. Actual pilot measurements | Pilot kit ready | Pilot 0 |
| F. Willingness-to-pay evidence | ROI model is illustrative, zero-benefit $0 first | NONE — WTP unmeasured |

Why an operator needs it beside SDK/Horizon/SDP: SDK builds and
submits, Horizon records and answers by hash, SDP disburses and tracks
inside one tenant, wallets/signers sign. None reserves one payout
intent across channels or forbids the blind retry after a timeout.
Praesidium adds that assurance layer only. It deliberately does not
replace any of them.

## Documentation classification

Judge-essential: README, JUDGE-GUIDE, judge.html, compare.html,
PROOF-MATRIX, this report. Developer-essential: ARCHITECTURE,
SECURITY, TECHNICAL-REFERENCE, INTEGRATION, QUICKSTART. Security
evidence: SECURITY.md, CLAIMS.md, proof matrix, validation-report.
Historical/archive: dated reports in docs/INDEX.md Layer 3, preserved
as labelled evidence, not current claims. Redundant restatements link
to the one authoritative source per topic in docs/INDEX.md; nothing
load-bearing was deleted or moved, so links and CI evidence survive.

## Scorecard (honest, evidence-based)

| Category | Target | Final | Evidence | Deduction reason |
|---|---:|---:|---|---|
| Code Quality | 9.5 | 9.0 | JS 662 pass / 0 fail / 32 skipped, Rust 65, parity/differential, docs gate | JS demo path does not invoke Rust at runtime; complexity remains high |
| Innovation | 9.5 | 8.5 | Cross-channel reservation + UNKNOWN hold + verifiable receipt in one loop | Components individually known; novelty is composition |
| Working Product | 9.5 | 9.0 | demo:ae 5/5, proof, judge:path 4/4, testnet runs | No production deployment |
| Stellar Ecosystem Relevance | 9.5 | 9.0 | SDP smoke, x402 testnet, Soroban anchor, Horizon verification | MPP mapping-only; mainnet none |
| UX/UI | 9.5 | 9.0 | 30-second judge page, three actions, A–E demo, mobile screenshots | Dense advanced surface remains behind details |
| Market Fit | 9.5 | 5.5 | Hierarchy A–C present | D/E/F absent: interviews 0, pilot 0, WTP unmeasured |
| Evidence & Reproducibility | 9.5 | 8.5 | One-command proof/demo, clean-room package, canonical validation | Independent reviewer 0, external reproduction 0, audit 0 |
| Presentation | 9.5 | 9.0 | One story, three pillars, four-step workflow everywhere | Many historical docs still indexed as archive |

Overall ≈ **8.4/10**, not 9.5. The gap is external validation, not
code: one operator running the pilot kit moves Market Fit more than
any further feature. Odds if submitted (estimate): Top 10 32–47%,
Top 5 14–24%; without submission 0%.

## Remaining weaknesses, prioritized

1. Pilot operator 0; interviews 0; WTP unmeasured.
2. Independent reviewer 0; security audit 0; production 0.
3. Shared PostgreSQL is not proof of production HA; automated failover controller and durable PostgreSQL fencing
   authority exist and are tested; production HA / real multi-host
   orchestrator proof does not exist.
4. Exactly-once is a local reservation guarantee, not network
   settlement exactly-once; an operator signing outside Praesidium
   cannot be controlled.
5. Video held by owner decision; BUIDL not submitted.

Reproduce: `npm ci && npm run demo:ae && npm run proof && npm run validate`.
