# Innovation Differentiation — Cross-Channel Payment Intent Protection

<!-- docs-consistency: v1
status: current
commit: b1bf07b
timestamp: 2026-12-27T07:25:00+07:00
reproduction: npm run demo:channels && node --test test/cross-channel-intent.test.mjs
result: innovation differentiation; pilot 0, no independent reviewer
validation: operator-run
-->

> "Stellar Praesidium protects payout operators from duplicate and
> uncertain payments across multiple channels. It makes every payment
> decision traceable and every recovery decision evidence-based."

Three values only: **PROTECT** (one obligation, one execution claim) ·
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
Channels*: API + worker retry + recovery process concurrently →
one ALLOW, two DUPLICATE; amount changed to 500 → CONFLICT; timeout →
UNKNOWN held; one not-found → still UNKNOWN; bound ledger evidence →
SETTLED exactly once; receipt chain verified, tamper rejected.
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
keys, signing, or submission. It does not claim to prevent all
Stellar payment risks: a payout that never passes through the intent
gate, a compromised operator key, or a wrong obligation id supplied
by the operator are outside this layer.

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
(pilot 0, interviews 0). Evidence: OPERATOR-NEED-VALIDATION.md,
CROSS-CHANNEL-PROBLEM-EVIDENCE.md, MARKET-FIT-VERDICT.md;
reproduce with `node scripts/operator-need-comparison.mjs`.

Not production-ready; pilot 0, no independent reviewer.
