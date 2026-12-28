# Innovation Differentiation — Cross-Channel Payment Intent Protection

<!-- docs-consistency: v1
status: current
commit: 68b21a4
timestamp: 2026-12-28T19:46:00+07:00
reproduction: npm run demo:channels && node --test test/cross-channel-intent.test.mjs
result: synchronized to anchor 68b21a4; JS 818 pass / 0 fail / 35 skipped operator-run; pilot 0, independent reviewer 0, no security audit, not production-ready
validation: operator-run
-->

> "Stellar Praesidium protects payout operators from duplicate and
> uncertain payments across multiple channels. It makes every payment
> decision traceable and every recovery decision evidence-based."

Three values only: **PROTECT** (one tenant + obligation, at most one execution permission through the gate against the same shared store) ·
**RECOVER** (uncertain outcomes resolved from evidence) · **VERIFY**
(proof-carrying decision receipts). Workflow PROTECT → RECOVER → VERIFY;
validity checking is the first part of PROTECT.

## The innovation

Ordinary payment systems deduplicate per request, per transaction, or
per system. A marketplace payout obligation escapes all three: the API
times out, a worker retries with a new request id, a recovery process
re-presents it, a second instance races the first, or another rail
pays the same seller for the same period. Each attempt is a new,
valid Stellar transaction; none of the standard tools remembers the
*business obligation*.

Praesidium's core is **Cross-Channel Payment Intent Protection**
(`src/cross-channel-intent.mjs`): identity is the business obligation
(`tenantId + obligationId`), canonicalized with the exact execution
payload (sender, destination, asset+issuer, amount in stroops,
network, memo). Channel and request id are excluded by construction;
amount+recipient similarity is never identity, so legitimate recurring
payouts stay distinct. Audit note: the pre-existing Duplicate Guard
keyed sender+idempotency-key and blocked every repeat identically —
it could not distinguish a duplicate from a changed-payload conflict,
had no cancelled state, and emitted no per-decision proof. This layer
reuses its store/atomicity patterns and adds the missing semantics;
it does not duplicate the guard.

## Decisions (explicit, fail-closed)

| Decision | Meaning |
|---|---|
| `ALLOW` | First claim of the obligation (or retry generation after proven failure). Only this claim may sign. |
| `DUPLICATE` | Same obligation, same canonical payload, already claimed/submitted/settled. Refused before signing. |
| `CONFLICT` | Same obligation, changed payload (amount/recipient/asset/issuer/sender/network/memo, fields named), or resubmitted after cancellation. Human resolution required. |
| `HOLD` | Cannot decide safely: malformed intent, or proven failure awaiting an explicit recovery decision. |
| `UNKNOWN` | Prior outcome uncertain. Retry forbidden on every channel until ledger evidence resolves it. |

## Coordination scope (honest per store)

Semantics are one pure reducer (`decideIntent`/`transitionIntent`)
shared by every store; only the atomicity scope differs:

- **Memory** — one process. Concurrent channels serialize; exactly
  one ALLOW (32-way test). Not cross-instance.
- **File** (`FileIntentStore`) — one host: lockfile +
  reload-inside-lock + atomic rename; decision chain verified on
  load, survives restart; 4-process race test yields one ALLOW.
  Not multi-host.
- **PostgreSQL** (`src/stores/postgres-intent.mjs`) — shared
  database across instances: `PRIMARY KEY (intent_id)`, advisory
  transaction locks (intent, then chain), `UNIQUE (prev_receipt_hash)`
  backstop; claim + receipt append are one transaction. CI runs the
  16-way concurrency test against postgres:17. One database (or an
  operator-run HA pair) — not proof of production HA, and DB
  credentials are inside the trust boundary. No in-memory lock is
  ever described as distributed safety.

## Recovery intelligence

`assessRecovery` decides from evidence, never from a timeout:
`CONFIRMED_SUCCESS` (complete ledger evidence bound to the intent),
`CONFIRMED_FAILURE` (ledger-included failed transaction),
`SAFE_TO_RETRY` (only after proven failure plus an explicit second
recovery pass, or absence proven by a complete multi-source scan past
the validity window), `PENDING_RECONCILIATION` (incomplete evidence),
`UNKNOWN` (contradictory evidence, or a single "not found" — which
proves nothing). UNKNOWN is never converted to success or failure,
and proven failure never auto-authorizes a retry in the same breath.

## Proof-carrying decisions

Every evaluation and transition appends a hash-chained receipt:
intent id, canonical payload hash, decision, reason code, conflict
fields, evidence references, ledger reference, timestamp,
prev/current receipt hash. `verifyDecisionChain` checks sequence,
linkage, and hashes without trusting the UI; tamper, replay, and
reorder are rejected in tests. Receipts carry hashes and ids only —
never secrets, keys, or raw business payloads (asserted in tests).

## Demonstration

`npm run demo:channels` — *The Same Payout Arrives Through Three
Channels*: the same payout via API + worker retry + manual resend concurrently →
one ALLOW, two DUPLICATE; amount changed to 500 → CONFLICT; timeout →
UNKNOWN held; one not-found → still UNKNOWN; bound ledger evidence →
SETTLED on bound ledger evidence in this simulation; receipt chain verified, tamper rejected.
Label: LOCAL SIMULATION, real engine, deterministic fixtures,
in-memory store; nothing signed or submitted; fixture hash/ledger are
not a real transaction. Before/after: without Praesidium each retry
is a new valid transaction (baseline modelled from documented
SDK/Horizon/SDP capabilities; SDP itself is not run, and SDP does
track its own tenant disbursements — the gap is the retry outside
that one record). Visual: judge.html and compare.html three-channel
sections.

## Differentiation vs Stellar infrastructure (honest)

- **SDK** builds/signs/submits; sequence numbers stop replay of the
  *same* transaction, not a second payment for the same obligation.
- **Horizon/RPC** are authoritative read APIs; read-only, hash-first,
  they cannot reserve, block, or forbid a resend.
- **SDP** disburses in bulk and tracks its own tenant records; that
  tracking does not follow the obligation into a second batch, manual
  wallet payment, or another channel.
- **Wallet/signer** signs what is presented; it sees a transaction,
  not the business fact "this seller was already paid for June".
- **Existing idempotency** (per-system keys, sequence numbers) is
  real and credited; it does not span channels/systems or carry
  conflict/UNKNOWN semantics with proof.

Praesidium is the payment-intent assurance and reconciliation layer
beside that infrastructure — never a replacement, never custody,
keys, signing, or submission. **Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it. A compromised operator key or a
wrong obligation id supplied by the operator is likewise outside
this layer.

## Innovation assessment (evidence-based)

Before: Innovation 8.5/10 — strong closed loop, but cross-channel
identity was a reservation key, duplicates and conflicts were
indistinguishable, and decisions carried no per-decision proof.
After: **8.5–9.0/10** — the obligation-identity model, five explicit
fail-closed decisions, scoped atomic coordination (process/host/
shared-DB), evidence-graded recovery, and proof-carrying receipts are
implemented and tested (21 new tests + PostgreSQL CI variant), and
demonstrable in one command. Not higher: pilot 0, independent
reviewer 0, no external operator has run it, Market Fit stays 5.5,
overall stays ±8.4/10. The remaining gap is external validation, not
another feature.

## Competitive alternatives (merged 27 Dec 2026)

Individual capabilities exist elsewhere; the claim is the integrated loop.
No competitor is claimed unable to perform a function without evidence.

| Alternative | What it does well | Where Praesidium adds value |
|---|---|---|
| Stellar simulation / wallet preflight | catches some failures pre-signing | batch risk summary + duplicate guard + recovery + receipts in one workflow |
| Payment orchestration / SDP | sends disbursements at scale | assurance layer beside SDP: validate, reserve, recover, prove |
| Transaction monitoring | observes outcomes | explicit UNKNOWN state machine that refuses blind reissue |
| Reconciliation tools | matches records after the fact | one-to-one ledger reconciliation tied to reservations/receipts |
| On-chain guardrail vaults (sampled field) | enforcement on-chain | recovery/reconciliation/evidence depth; Praesidium has no vault enforcement |
| x402 recovery tools (sampled field) | narrow agent-payment recovery | batch operator scope beyond x402; adapters here are mapping-only |

Differentiation = pre-execution validation + duplicate protection + execution
controls + UNKNOWN recovery + ledger-backed verification + verifiable receipts,
with no custody. Weaknesses: pilot 0, no independent reviewer,
testnet only, no consumer surface, not production-ready. Field sampling basis: 23 Dec 2026, ~95 builds sampled.

## Operator-need differentiation (27 Dec 2026, A-F test)

| Capability | Existing infrastructure (documented) | Praesidium |
|---|---|---|
| Transaction construction/signing/submission | SDK, wallet, SDP do this | does not sign or submit |
| Replay of the same transaction | protocol sequence + Horizon | not claimed as ours |
| Disbursement tracking in one tenant | SDP, credited | complements, sits beside |
| Business-obligation identity across channels | only if operator persists one obligation key everywhere | implemented (tenant+obligation, canonical payload) |
| Payload conflict on same obligation | same-key parameter check (Stripe-style) | CONFLICT with changed fields, any channel |
| UNKNOWN recovery policy | client polling by hash (Horizon docs) | fail-closed hold, evidence-bound recovery |
| Proof-carrying decision receipts | not in SDK/Horizon/SDP scope | hash-chained, independently verifiable |

Verdict: complement, not duplication — and demand NOT VALIDATED
(pilot 0, interviews 0). Evidence: archive/OPERATOR-NEED-VALIDATION.md,
archive/CROSS-CHANNEL-PROBLEM-EVIDENCE.md, MARKET-FIT.md;
reproduce with `node scripts/operator-need-comparison.mjs`.

Not production-ready; pilot 0, no independent reviewer.

## Hardening evidence (merged 28 Dec 2026)

The innovation is not bigger, it is proven — real cross-instance
coordination, Rust–JavaScript parity by shared fixtures, and an
explicit trust boundary. Three pillars unchanged.

### Real PostgreSQL cross-instance validation

`npm run demo:postgres:channels`
(`scripts/demo-postgres-cross-instance.mjs`): every instance is a
separate Node.js process with its own connection pool, coordinating
only through one shared PostgreSQL database (`PRIMARY KEY
(intent_id)`, advisory transaction locks intent-then-chain, `UNIQUE
(prev_receipt_hash)` backstop, claim + decision receipt in one
transaction). Without a configured PostgreSQL the script exits **2
NOT RUN** with the exact prerequisite and never substitutes an
in-memory simulation; CI wires it with a required `POSTGRES
CROSS-INSTANCE DEMO PASS` marker. Scenarios executed (operator-run
locally against PostgreSQL 16, CI against postgres:17): 2 instances
concurrent → exactly one ALLOW; restart → DUPLICATE; 4 instances →
one ALLOW; 16 concurrent → one ALLOW, 15 DUPLICATE; changed amount
from another instance → CONFLICT; timeout UNKNOWN → retry from a new
instance held UNKNOWN; crash before commit → rolled back, no partial
claim; crash after commit → claim survived; unreachable database →
ERROR, never a false ALLOW; receipt chain verified, no fork.
Honest scope: one database (or an operator-run HA pair); not proof
of production HA; the payout is a fixture — nothing signed/submitted.

### Rust–JavaScript parity (internal testing evidence)

Cross-Channel Payment Intent Protection originally existed only in
JavaScript — parity was not proven and is not retro-claimed.
`rust/src/intent.rs` is now the Rust specification of the same
semantics (canonical intent identity, stroop amount normalization
with int64 bound, asset/issuer normalization, StrKey validation,
five fail-closed decisions, evidence-graded recovery, proof-carrying
receipt sealing/verification). Parity is proven by shared
deterministic fixtures (`test-vectors/intent-differential.json`,
consumed by both suites; receipt hash byte-identical), not asserted.
Storage/coordination remains JavaScript-side; JavaScript never calls
Rust at runtime. Fixtures are ASCII. Operator-run parity evidence,
not independent validation, and not a customer feature.

### Recovery, security, and failure testing

Recovery matrix: ledger success, ledger-included failure, not-found
(one check proves nothing), validity window, operation mismatch,
incomplete/malformed/contradictory evidence, settled intents never
recovered into a new payment. Fixtures are labelled; real testnet
evidence stays separate. Regression tests: tenant isolation,
receipt-chain tail truncation against a pinned head/length, head
removal, lifecycle steps cannot be skipped, only the claim holder
advances a claim, NOT RUN contract of the PostgreSQL demo; existing
32-way concurrency, cross-process file-store race, PostgreSQL
16-way concurrency in CI, receipt tamper/replay/reorder, cancelled
resubmission, malformed fail-closed HOLD.

Trust boundary, plainly: a hash chain proves the presented history
is internally consistent; it does not prove the operator or database
did not rewrite the whole history. Tail truncation is detectable
only against a head anchored outside the operator's control.
Database credentials are inside the trust boundary; the guarantee
is the local one-execution-permission claim inside the boundary
above, not network-wide exactly-once settlement.

Assessment after hardening: Innovation **8.5–9.0/10, unchanged as a
range, evidence stronger**. Not higher: pilot 0, independent
reviewer 0, external reproduction 0, WTP unmeasured, Market Fit
5.5. Risks: no external operator validation, production HA
unproven, a payout bypassing the intent gate is outside this layer.
