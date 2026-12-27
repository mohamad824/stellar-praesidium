# Innovation Hardening — Cross-Channel Intent, Proven

<!-- docs-consistency: v1
status: current
commit: b1bf07b
timestamp: 2026-12-27T07:50:00+07:00
reproduction: npm run demo:postgres:channels && node --test test/intent-differential.test.mjs test/cross-channel-intent.test.mjs && cargo test --manifest-path rust/Cargo.toml --test intent_differential
result: innovation hardening; pilot 0, no independent reviewer
validation: operator-run
-->

Final hardening of Cross-Channel Payment Intent Protection
([INNOVATION-DIFFERENTIATION.md](INNOVATION-DIFFERENTIATION.md)):
the innovation is not bigger, it is proven — real cross-instance
coordination, Rust–JavaScript parity by shared fixtures, and an
explicit trust boundary. Three pillars unchanged: **PROTECT** (one
business obligation, one execution claim) · **RECOVER** (never
blindly retry an uncertain payment) · **VERIFY** (every payment
decision has verifiable evidence).

## P0 — Real PostgreSQL cross-instance validation

`npm run demo:postgres:channels`
(`scripts/demo-postgres-cross-instance.mjs`). Every instance is a
separate Node.js process with its own connection pool, coordinating
only through one shared PostgreSQL database
(`src/stores/postgres-intent.mjs`: `PRIMARY KEY (intent_id)`,
advisory transaction locks intent-then-chain, `UNIQUE
(prev_receipt_hash)` backstop, claim + decision receipt in one
transaction). No in-memory lock is presented as cross-instance
proof.

Without a configured PostgreSQL (`PRAESIDIUM_PG_URL` /
`PRAESIDIUM_PG_URL` / `DATABASE_URL`) the script exits **2 NOT RUN**
with the exact prerequisite (`docker compose up -d --wait
postgres`, digest-pinned postgres:17) and never substitutes an
in-memory simulation. It is wired into the CI PostgreSQL job with a
required `POSTGRES CROSS-INSTANCE DEMO PASS` marker.

Scenarios executed (operator-run locally against PostgreSQL 16 and
in CI against postgres:17): 2 independent instances concurrent →
exactly one ALLOW; instance restart → DUPLICATE, no second ALLOW;
4 instances concurrent → one ALLOW; 16 concurrent requests → one
ALLOW, 15 DUPLICATE; changed amount from another instance →
CONFLICT; timeout UNKNOWN → retry from a new instance held UNKNOWN;
process crash before commit → transaction rolled back, no partial
claim; process crash after commit → claim survived, next instance
DUPLICATE; unreachable database → ERROR, never a false ALLOW.
Receipt chain verified at the end (no fork under concurrent
append). Honest scope: one database (or an operator-run HA pair);
this is not proof of production HA, and the payout is a fixture
obligation — nothing is signed or submitted.

## P0 — Rust–JavaScript architecture consistency

Audit answer: before this change the Rust kernel was authoritative
for verdict/guard/gate/recovery/settlement, but Cross-Channel
Payment Intent Protection existed only in JavaScript — parity for
this module was **not** proven and is not retro-claimed. Now
`rust/src/intent.rs` is the Rust specification of the same
semantics: canonical intent identity, amount normalization
(stroops, int64 bound, stricter than the kernel's generic
`parse_stroops`), asset/issuer normalization, StrKey destination
validation (base32 + CRC16-XModem), the five fail-closed decisions,
evidence-graded recovery outcomes, and proof-carrying receipt
sealing/verification.

Parity is proven by shared deterministic fixtures, not asserted:
`test-vectors/intent-differential.json` is consumed by both
`test/intent-differential.test.mjs` and
`rust/tests/intent_differential.rs` (20 canonical cases incl.
amount spellings, max int64 stroops, case-sensitive asset codes,
muxed/contract destinations, bad checksums; 13 decision cases;
12 recovery cases; receipt hash byte-identical). A canonicalization
divergence would produce different intent ids and fail a suite.

Explicit boundaries: storage/coordination (memory/file/PostgreSQL
stores) remains JavaScript-side — the Rust kernel decides, it does
not persist, and JavaScript still never calls Rust at runtime.
Fixtures are ASCII; id/memo length is UTF-16 code units in both
implementations, but non-ASCII whitespace classification is not
fixture-proven. This is operator-run parity evidence, not
independent validation.

## P1 — Stellar recovery, differentiation, demonstration

Recovery matrix tests cover ledger success, ledger-included
failure, not-found (one check proves nothing), validity window not
yet passed vs proven absence past it, operation mismatch
(asset/destination differ), incomplete ledger evidence, malformed
hash, contradictory sources, and settled intents that can never be
recovered into a new payment. Fixtures are deterministic and
labelled; real testnet evidence stays separate in
TESTNET-EVIDENCE records and is never mixed with fixtures. No real
payment was sent for this work.

Capability-by-capability differentiation (transaction construction,
signing, submission, business obligation identity, cross-channel
duplicate protection, payload conflict detection, UNKNOWN recovery
policy, proof-carrying decision receipts) is on compare.html:
existing infrastructure is credited where a capability exists
inside one system (SDP in-tenant records, per-system idempotency
keys, sequence-number replay protection); the gap Praesidium fills
is end-to-end across channels. Positioning: "Praesidium is a
payment-intent assurance and reconciliation layer that complements
Stellar infrastructure. It protects business payment obligations
across execution channels without replacing Stellar's SDK, Horizon,
RPC, SDP, wallets, or signers."

Judge demonstration: *One Seller. One Payout. Three Channels. One
Execution.* (judge.html / compare.html, `npm run demo:channels`,
SIMULATION labelled) and *Two Independent Instances, One Shared
Database* (`npm run demo:postgres:channels`, real PostgreSQL,
counts of ALLOW/DUPLICATE/CONFLICT/UNKNOWN/ERROR, receipt-chain
verification, coordination scope and duration printed).

## P1 — Security and failure testing

Added regression tests: tenant isolation (same obligation id under
another tenant is a different intent; another tenant's claim cannot
advance it), receipt-chain tail truncation detected against a
pinned head/length (`verifyDecisionChain` now accepts
`expectedHead`/`expectedLength`), head removal, lifecycle steps
cannot be skipped (RECOVER from CLAIMED refused), only the claim
holder may advance a claim, settled never becomes a new payment,
validity-window and mismatch recovery cases, and the NOT RUN
contract of the PostgreSQL demo. Existing coverage already held:
32-way concurrency, cross-process file-store race, PostgreSQL
16-way concurrency in CI, receipt tamper/replay/reorder, cancelled
resubmission, malformed fail-closed HOLD.

Trust boundary, stated plainly: a hash chain proves the presented
history is internally consistent; it does not prove the operator or
database did not rewrite or truncate the whole history. Tail
truncation is detectable only against a head anchored outside the
operator's control (published, countersigned, or ledger-anchored).
Whoever controls the store and every copy of the head controls the
history — receipts make silent edits evident, not impossible.
Database credentials are inside the trust boundary; exactly-once
is the local claim guarantee, not network settlement.

## Assessment

Innovation before this hardening: 8.5–9.0/10. After: **8.5–9.0/10,
unchanged as a range, but the evidence under it is stronger** —
cross-instance coordination is now demonstrated with independent
processes instead of only asserted from the store design, and
Rust–JS parity for the innovation module is fixture-proven instead
of absent. Not higher: pilot 0, independent reviewer 0, external
reproduction 0, WTP unmeasured, Market Fit stays 5.5, overall
±8.4/10. Risks that can still reduce judge scoring: no external
operator validation, Market Fit evidence is need-based not
adoption-based, production HA unproven, and a payout that bypasses
the intent gate is outside this layer.
