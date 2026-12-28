# Architecture — Stellar Praesidium

**Payment Assurance Infrastructure — Secure Every Payment. Recover Every Failure.**

One closed loop, one receipt (GateCheck/SettleBack are internal engine names from before the rename, not separate products):
Stellar Praesidium protects marketplace payouts against duplicate payments, uncertain settlement outcomes, and unsafe recovery.
Three pillars: PROTECT (check payments before execution, prevent
duplicate and unauthorized payment execution; unsigned handoff) →
RECOVER (resolve uncertain and failed payments safely) → VERIFY (prove
payment outcomes with verifiable evidence). Internal
modules below map into these three pillars; internal names are unchanged. Praesidium sits
beside SDP, wallets and signers; it does not replace them.
No custody, no keys, no signing, no submission anywhere in Praesidium.

**In plain language:** Praesidium checks a payout before it is signed,
claims it once in the shared store so no channel presenting the same stable reference through the gate can execute it again, investigates unclear
results instead of resending, and keeps proof anyone can re-check.
The operator's own wallet still signs and sends the payment.
Everything below is the engineering detail behind those three pillars.

Status: customer pilot 0, no independent reviewer/audit, traction 0
(see [CLAIMS.md](CLAIMS.md)). This document describes the design as
built and tested, including its honest boundaries.

## Diagram

```mermaid
flowchart TD
    OP[Operator / PSP / SDP] -->|payout + stable idempotency key| VAL
    subgraph PRAESIDIUM[Stellar Praesidium — no custody, no keys]
        VAL[PROTECT — validity check<br/>GO / RISKY / WILL FAIL + unsigned repair]
        RES[Duplicate Guard reservation<br/>sender + idempotency_key<br/>PostgreSQL UNIQUE arbiter]
        GATE[Final gate verifyBeforeSigning<br/>sequence freshness + simulation<br/>+ reservation binding + XDR binding]
        AUTH[One-time signing authorization A/B/C<br/>envelope burned on consume]
        DET[Monitor / detector<br/>NOT_SUBMITTED SUBMITTED PENDING<br/>CONFIRMED FAILED UNKNOWN]
        REC[RECOVER<br/>diagnose per op<br/>staged repair verification<br/>unsigned recovery plan]
        RECON[Reconciliation<br/>expected vs on-chain one-to-one]
        VER[VERIFY<br/>receipt: SHA-256 integrity<br/>+ replay registry]
        VAL --> RES --> GATE --> AUTH
        DET -->|FAILED only| REC
        REC -->|reissue-eligible, fresh evidence| RES
        DET --> RECON --> VER
        GATE --> VER
    end
    AUTH -->|unsigned XDR, one execution permission| SIGNER[Human signer / wallet<br/>outside Praesidium]
    SIGNER -->|sign + submit| STELLAR[Stellar network]
    STELLAR -->|Horizon read-only evidence| DET
    VAL -.->|read-only| HORIZON[Horizon]
    REC -.->|fresh account evidence| HORIZON
```

ASCII fallback (same flow):

```
operator payout (+ idempotency key)
  -> PROTECT validity check: GO/RISKY/WILL FAIL + unsigned repair
  -> Duplicate Guard reservation (sender+key; PostgreSQL UNIQUE)
  -> Final gate: sequence freshness + simulation + reservation binding
                 + XDR-to-plan binding under pinned network
  -> one-time signing authorization, forms A/B/C below (envelope burned on consume)
  -> human signer / wallet OUTSIDE Praesidium signs + submits
  -> Monitor: NOT_SUBMITTED/SUBMITTED/PENDING/CONFIRMED/FAILED/UNKNOWN
       CONFIRMED -> reconcile -> VERIFY receipt
       FAILED    -> RECOVER (diagnose, staged repair verification,
                    unsigned plan) -> reserve -> final gate -> signer
       UNKNOWN/PENDING -> hold, investigate; NEVER reissue
```

## Modules

| Module | Decision | Rust kernel (authoritative) | JS transport |
|---|---|---|---|
| PROTECT (validity check + unsigned handoff; validation is part of PROTECT, not a pillar, and the handoff is not execution) | preflight verdict + unsigned repair, reservation + final gate | `rust/src/verdict.rs` aggregation, `rust/src/guard.rs`, `gate.rs`, `pg_store.rs` | `src/engines/guard.mjs`, `planner.mjs`, `src/signing-gate.mjs` (XDR byte binding), `src/integrations.mjs` wallet adapter |
| RECOVER | diagnosis, staged repair verification, recovery plan, reconciliation | `rust/src/diagnosis.rs`, `recovery.rs`, `settlement.rs`, `submission.rs` | `src/engines/root-cause.mjs`, `recovery-verification.mjs`, `submission-state.mjs`, `reconciler.mjs`, `detector.mjs` |
| VERIFY | receipt integrity + replay | `rust/src/receipt.rs`, `evidence.rs` | `src/evidence-receipt.mjs` |

Surfaces: SDK `src/index.mjs`, CLI `bin/praesidium.mjs`, MCP stdio
`bin/praesidium-mcp.mjs` (read/decision tools only), REST `src/rest.mjs`
(decision/read only, no sign/submit route), demo `src/demo.mjs`
(simulated fixtures, labelled), archived benchmark tooling `src/internal/benchmark.mjs`
(internal only, not a product surface or production capacity).

## Execution paths — exactly what runs where

| Path | Runtime | Rust invoked? | Evidence label |
|---|---|---|---|
| Judge demo (`npm run demo:60` / `demo:60`, browser flow) | JavaScript engines in `src/` only, offline | **No** — no cargo, no Rust binary | LOCAL SIMULATION |
| SDK / CLI / REST / MCP (`src/index.mjs`, `bin/praesidium.mjs`, `src/rest.mjs`) | JavaScript orchestration + Horizon/XDR transport | **No** — JS does not spawn Rust | operator-run / testnet where labelled |
| Rust kernel (`rust/`, crate `praesidium-kernel`) | Standalone Rust library/binary for Rust consumers | It **is** Rust | authoritative decision specification |

"Rust is authoritative" means the kernel is the decision specification:
parity vectors and differential tests require the JavaScript engines to
produce identical decisions for identical inputs, and JS must never
override a kernel decision. It does **not** mean the JavaScript runtime
calls Rust. The judge demo therefore proves the JS engines' behaviour
offline; Rust equivalence is proven separately by the parity/differential
suites in CI, not by the demo. Rust-only consumers still need the
JavaScript XDR byte-binding step before signing — the kernel does not
parse XDR.

## JS / Rust boundary (read this before trusting a verdict)

JavaScript runs the product: the obligation engine
(`PraesidiumClient` + stores), Horizon/XDR transport, unsigned XDR
construction via the official Stellar JS SDK, and XDR byte binding
(`src/signing-gate.mjs`) before any READY verdict. The Rust kernel
(`rust/`, crate `praesidium-kernel`, zero mandatory dependencies;
PostgreSQL is the optional `postgres` feature) is the same decision
rules written independently — a rulebook and a referee. The two
never call each other at runtime; identical fixtures go to both and
CI fails unless decisions and receipt hashes match. A Rust-only
consumer must not sign on a kernel verdict alone (the kernel does
not parse XDR).

## State machines

Submission outcome (per payout; `submission-state.mjs` /
`rust/src/submission.rs`):

```mermaid
stateDiagram-v2
    [*] --> NOT_SUBMITTED
    NOT_SUBMITTED --> SUBMITTED: gate-authorized submission recorded
    SUBMITTED --> PENDING: looked up, not in ledger, timebounds alive
    SUBMITTED --> UNKNOWN: lookup error / contradictory evidence
    PENDING --> UNKNOWN: evidence lost or contradictory
    UNKNOWN --> PENDING: lookup again, still pending
    SUBMITTED --> CONFIRMED: ledger proof
    PENDING --> CONFIRMED: ledger proof
    UNKNOWN --> CONFIRMED: ledger proof only
    SUBMITTED --> FAILED: ledger failure or proven expiry
    PENDING --> FAILED: ledger failure or proven expiry
    UNKNOWN --> FAILED: ledger failure or proven expiry only
    CONFIRMED --> [*]
    FAILED --> [*]: recovery planning may start
```

Staged recovery repair (per failed payout; `recovery.rs` /
`recovery-verification.mjs`): DIAGNOSED → REPAIR_REQUIRED →
REPAIR_PROPOSED → REPAIR_EXECUTED_BY_OPERATOR → REPAIR_VERIFIED →
REISSUE_ELIGIBLE → REISSUE_PROPOSED → SETTLEMENT_VERIFIED, or
ESCALATED for unknown/ambiguous classes. A plan proves nothing; a
submitted repair proves only submission; eligibility requires fresh
ledger evidence, revalidated immediately before reissue.

## Trust boundaries

- **Untrusted:** caller-supplied plans, XDR, metadata, hashes,
  facilitator/PSP claims, Horizon responses (stale/partial/error =
  UNKNOWN, never OK), serialized gate verdicts.
- **Trusted only after verification:** envelope bytes (bound to
  plan), ledger evidence (exact operation proof), reservation store
  (unique constraint), receipt digests (recomputed).
- **Outside Praesidium by design:** signing keys, wallet, submission,
  the operator's decision to sign. Praesidium makes the unsafe state
  unmissable (DRAFT — DO NOT SIGN); it cannot stop out-of-band
  signing. See [THREAT-MODEL.md](THREAT-MODEL.md).

## Data flow invariants

**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.

1. Reserve before gate; gate before authorization; authorization
   consumed exactly once per envelope; settle only with ledger proof.
2. FAILED is the only entry to recovery; UNKNOWN is unproven, not
   FAILED, and UNKNOWN/PENDING/SUBMITTED hold. Reissue re-enters at reservation + gate, never directly at
   the signer.
3. Every claim in CLAIMS.md maps to a reproducible test; see
   [TEST-RESULTS.md](TEST-RESULTS.md) and
   [docs/INDEPENDENT-VALIDATION.json](docs/INDEPENDENT-VALIDATION.json).

## Internal modules mapped to the three pillars (diagram)
```mermaid
flowchart LR
  V[PROTECT validity check] --> E[PROTECT reserve+gate unsigned handoff]
  E --> M[Monitor polling] --> R[Recover restart-resumable]
  R --> VF[Verify hash chain + portal]
  E -. operator signs outside .-> L[(Stellar ledger / Horizon)]
  L --> M
  VF --> C[(SQLite / PostgreSQL chain UNIQUE prev_hash)]
```
New modules: assurance, chain, recovery-machine, ledger-settlement,
hashchain-store, simulator12; Rust assurance.rs parity mirror.

## Fase 6–11 additions
- **Parity layer:** `test-vectors/parity-vectors.json` (1,200 cases,
  independent spec oracle in `scripts/generate-parity-vectors.mjs`)
  executed by both `test/parity-vectors.test.mjs` and
  `rust/tests/parity_vectors.rs`; CI `parity-differential` job also
  checks generator drift. Rust kernel remains authoritative; JS must
  never disagree on authorization-relevant decisions.
- **Verifier:** `src/verifier.mjs` is pure/browser-compatible (pure-JS
  SHA-256 `src/sha256.mjs`, pure StrKey in `src/validate.mjs`), so
  dashboard/portal/CLI run identical production code. Statuses
  VERIFIED/INVALID/INCOMPLETE/EXPIRED/UNVERIFIED; VERIFIED is
  internal integrity/binding/freshness, never payment proof.
- **Browser surfaces:** `index.html` simulator computes outcomes live
  via `validateAssurance`; `verify.html`/`evidence.html` fetch
  committed evidence and verifier-check it in-page. No hardcoded
  outcome tables.
- **Testnet evidence:** `docs/TESTNET-EVIDENCE-10.json` (10 scenarios,
  reservation-bound settlements) supersedes the legacy 5-scenario
  file, which is kept untouched for history.

## Ecosystem-native assurance layer (25 Dec 2026)

**Independent Payment Assurance for the Stellar Ecosystem — Works
with Stellar. Protects what happens around every payment.**
`src/ecosystem.mjs` sits beside SDP, Stellar RPC/Horizon, the SDK,
wallets/signers without recreating bulk (x402/MPP are archived, not active integrations)
processing, RPC, wallet infrastructure, submission, or SDP
retry/channel-account management. Components, each with a documented
API: policy-as-code engine (`evaluatePolicy`), cross-system
idempotency guard (`CrossSystemIdempotencyGuard` over the existing
DuplicateGuard backends), independent reconciliation
(`reconcileIndependent`), verifiable receipts
(`issueVerifiableReceipt`/`verifyVerifiableReceipt`), execution
authorization gate (`ExecutionAuthorizationGate`, single-use,
content+network bound), and external adapters (`createSdpAdapter` —
tested against an operator-run local SDP 7.2.0 deployment
(testnet SUCCESS ledger 6434451, smoke ledger-verified 1/1);
not a third-party tenant, not production, no direct-integration
claim beyond that run). See
docs/TECHNICAL-REFERENCE.md, docs/SDP-INTEGRATION.md,
docs/INNOVATION-DIFFERENTIATION.md, docs/TECHNICAL-REFERENCE.md,
docs/RECEIPT-VERIFICATION.md, docs/INNOVATION-DIFFERENTIATION.md.

Signing scope (A/B/C): A. In-memory unsigned authorization is single-process only. B. File-backed signed authorization and the file burn registry are cross-process on one host/shared filesystem, not multi-host. C. PostgreSQL-backed signed authorization and the PostgreSQL burn registry are shared across hosts using the same PostgreSQL database; this is not proof of production HA.

## Batch assurance (inside the pillars)

`src/batch-assurance.mjs` reuses canonical obligation identity and validation: batch safety gate (PROTECT), evidence timeline + exception queue (RECOVER), exact reconciliation + audit export (VERIFY). Canonical identity binds memo type+value (text/id/hash/return, JS+Rust parity fixtures). Reconciliation matching is one-to-one over full payment attributes (sender, recipient/muxed, asset+issuer, exact stroops, memo type+value); excess successful ledger payments surface as DUPLICATED from ledger attributes alone — real Stellar transactions carry no internal obligationId, and none is required. The exception queue is in-memory single-process (`ExceptionQueue`) or durable PostgreSQL (`PostgresExceptionQueue`: tenant-scoped tables, per-tenant advisory lock, decision + hash-chained history + status in one transaction, restart/cross-instance safe; one database, not production HA). Audit export CSV is bound by deterministic regeneration at verification plus a sealed csvHash. `scripts/batch-integration.mjs` runs the labelled end-to-end path in CI PostgreSQL. No new pillar, no signing/submission.
