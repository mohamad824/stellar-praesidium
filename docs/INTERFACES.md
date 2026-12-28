# Interfaces — Stellar Praesidium

<!-- docs-consistency: v1
status: current
commit: 68b21a4
timestamp: 2026-12-28T19:46:00+07:00
reproduction: npm run typecheck (interface inventory in body)
result: n/a — living interface inventory, no measured result claimed here
validation: operator-run
-->

**Payment Assurance Infrastructure. Secure Every Payment. Recover Every
Failure.** Three pillars only: **PROTECT → RECOVER → VERIFY** (checking a
payment is valid is the first part of PROTECT). Historical note:
Praesidium grew out of the GateCheck and SettleBack engines; those are
internal module names now, not separate products.

Versioned inventory of every interface Praesidium exposes or depends on.
Execution truth: **JavaScript runs the product** (the obligation
engine, stores, Horizon/XDR transport, dashboard); the Rust kernel is
the same decision rules written independently — a rulebook and a
referee for parity/differential testing. The two never call each other
at runtime. Companion:
[TECHNICAL-REFERENCE.md](TECHNICAL-REFERENCE.md) (audit,
exactly-once definition, STRIDE, shared semantics),
[../CLAIMS.md](../CLAIMS.md). Status honesty applies
throughout: pilot 0, independent reviewer 0, testnet evidence only, not
production-ready. Items marked **proposed** are policy this document
recommends; they are not yet enforced by code or CI.

## 1. Principles

1. **JS runs, Rust referees.** The JavaScript layer
   (`src/index.mjs`, `PraesidiumClient` on memory/file/PostgreSQL
   obligation stores) is the production decision path judges and
   operators actually execute, including Horizon/XDR transport and
   GateCheck preflight via `stellar-gatecheck` 2.1.7. The Rust
   kernel (`rust/`, crate `praesidium-kernel`, version `0.2.0`, zero
   mandatory dependencies) re-implements the decision rules
   independently; identical fixtures must decide identically in
   both, and parity/differential failure blocks release. Rust is
   internal testing infrastructure, not a runtime dependency and
   not a product feature.
2. **No custody interface exists.** There is no sign, submit, key-import,
   or secret-accepting interface on any surface. Secret-shaped input
   (`S` + 55 base32 chars) is refused. Execution is an unsigned handoff
   to the operator's human signer outside Praesidium.
3. **Fail-closed vocabularies.** Unknown/missing/stale evidence yields
   `UNVERIFIED`, `UNKNOWN`, `HOLD`, or `DRAFT — DO NOT SIGN` — never a
   permissive default. Only `GO` / gate-pass may proceed to signing, and
   `GO` is not a guarantee.
4. **Domain-separated, versioned formats.** Every digest and file format
   carries a `stellar-praesidium/<name>/v<n>` domain string (§6). A format
   change that alters canonical bytes is a new version, never a silent
   edit.
5. **Stroop-exact money.** Amounts are decimal strings (≤7 places) parsed
   to integer stroops (`i128` in Rust, `BigInt` in JS settlement paths);
   floats never decide identity or settlement. Known JS float paths are
   listed as debt in the audit report (P1-4).

## 2. Versioning policy

Current state: package and crate both `0.2.0`; REST under `/v1/*`; MCP
protocol `2024-11-05`, server version `0.2.0`; file/digest formats at
`v1` except plan digest `v2` and certificate body `v:1` (§6).

**Proposed policy (adopt before 1.0):**

- **SemVer for code interfaces** (crate, JS SDK, REST, MCP tools):
  breaking change ⇒ major bump (pre-1.0: minor bump + changelog entry);
  additive optional fields/parameters ⇒ minor; fixes ⇒ patch.
- **Format versions are independent of SemVer.** Readers must reject
  unknown format strings (current verifiers do) and must never guess a
  migration. Writers emit exactly one current version. A `v2` format
  ships with: spec in this file, sample file, JS + Rust + Python verifier
  support, and parity vectors — before any writer emits it.
- **Digest domains are immutable.** Changing canonicalization, field
  order, or domain string requires a new domain version; old digests
  remain verifiable under the old rules forever.
- **Parity gate:** any decision-semantics change lands with new/updated
  parity vectors in the same change; CI `parity-differential` (floor
  2,000 cases, count derived from the vectors file) must pass.
- **Deprecation:** mark in this file + code comment, keep one minor
  release, then remove with a major/minor bump per above. Bare-hash
  settlement helpers are already test-only by name
  (`mark_settled_unverified_test_only`) — that naming pattern is the
  template for dangerous back-compat.
- **Database schema** changes are additive (`ADD COLUMN IF NOT EXISTS`,
  new indexes) with idempotent `init()`; destructive migration requires
  a documented operator procedure. Table names differ by backend today
  (`settleback_reservations` JS, `aegis_reservations` Rust,
  `settleback_chain`/`aegis_chain`, `aegis_recovery_cases/audit`) — treat
  each backend's schema as its own interface; do not point two backends
  at one database expecting shared state.

## 3. Rust kernel interface (`rust/`, `praesidium-kernel` 0.2.0)

Library crate, edition 2021, MIT. Optional feature `postgres`
(`postgres` 0.19, default-features off) enables `pg_store`. Binary
`praesidium-kernel` (`demo`, `--version`, `verify-evidence <path|->`) and a
bench binary. Public modules:

| Module | Interface (key types/functions) | Owns |
|---|---|---|
| `verdict` | `Severity`, `Finding`, `Verdict`, `aggregate` | GO / RISKY / WILL FAIL aggregation |
| `assurance` | `Stroops`, `AccountId`, `IdempotencyKey`, `RiskVerdict` (`may_sign`), `FindingSeverity`, `aggregate_risk`, `LifecycleState`, `Json`, `canonical_json`, `chain_entry_hash`, `GENESIS_HASH` | Risk precedence FAIL > UNVERIFIED > RISKY > GO; lifecycle table; chain digest |
| `guard` | `Payout` (`is_well_formed`, fingerprint), `Status`, `Record`, `Check`, `ReserveOutcome`, `SettleOutcome`, `ReleaseOutcome`, `DuplicateGuard`, `DEFAULT_TTL_MS` (24h) | In-memory anti-duplicate reservation; settled never released |
| `gate` | `PlanStep`, `Plan`, `GateVerdict`, `stale_steps`, `unverified_steps`, `verify_before_signing`, `OPERATOR_ONLY_ACTIONS` | Final gate: sequence freshness + reservation binding (kernel does **not** parse XDR — JS binding required before signing) |
| `diagnosis` | `classify`, `failure_family`, `is_payout_relevant_raw`, `PAYOUT_FAMILIES`, `PAYOUT_CLASSES`, `REISSUE_ALLOWLIST`, `FailedOp`, `RecoveryAction`, `recovery_decision[_indexed]` | Failure classification; reissue allowlist (`success`, `op_no_trust`, `op_line_full`, `op_underfunded`); unknown ⇒ manual review |
| `recovery` | `RecoveryState`, `BalanceEvidence`, `AccountEvidence`, `PreconditionEvidence`, `RepairExecutionEvidence`, `AuditEvent`, `verify_audit_chain`, `RecoveryCase` | Staged repair verification; fresh-evidence + operator-authorization gates; audit chain |
| `settlement` | `LedgerOperation`, `LedgerTransaction`, `SettlementProof`, `verify_settlement[_at]`, `EvidenceEntry`, `RecoveryOutcome`, `recovery_outcome`, `FeeBumpLedgerEvidence/Proof`, `verify_fee_bump_settlement`, `LedgerEvidence`, `MAX_EVIDENCE_AGE_MS` (10 min), `validate_evidence_context` | Ledger-operation settlement proof; ambiguous identical ops prove nothing without bound index |
| `submission` | `SubmissionState`, `Lookup`, `SubmissionEvidence`, `classify_submission`, `SubmissionTracker` | NOT_SUBMITTED / SUBMITTED / PENDING / CONFIRMED / FAILED / UNKNOWN; uncertain never confirmed/reissued |
| `receipt` | `sha256_hex`, `ReceiptStatus`, `PaymentReceipt`, `verify_receipt`, `ReplayRegistry` | Canonical receipt bytes + SHA-256 integrity + replay/conflict registry |
| `evidence` | `EVIDENCE_BUNDLE_FORMAT`, `EVIDENCE_JSONL_FORMAT`, passphrases, `network_passphrase`, `VerifyOptions`, `EvidenceSummary`, `genesis_digest`, `chain_digest`, `verify_evidence`, `build_evidence_bundle`, `build_evidence_jsonl` | Evidence bundle build/verify (strictest verifier; JS mirrors it) |
| `fee_bump` | `FeeBumpQuote`, `fee_bump_quote[_checked]`, `FeeBumpEvidence`, `FeeBumpRecovery`, `fee_bump_recovery` | Replace-by-fee pricing decision |
| `pg_store` *(feature `postgres`)* | `ReservationBinding`, `POSTGRES_SCHEMA_SQL`, `PgGuardStore` (reserve / verified settle / release / chain append+verify) | Transactional store: `UNIQUE(sender, idempotency_key)` arbiter, advisory locks, conditional transitions, evidence-identity uniqueness |
| crate root | `TAGLINE`, `STAGES` (10), `normalize_asset`, `format_stroops`, `parse_stroops` | Shared constants; strict amount parsing (rejects >7 decimals, `.5`, `5.`, `+5`, whitespace, exponents, overflow) |

Notes: account IDs are shape-checked fail-closed in the kernel (G-shape);
full StrKey checksum validation is JS-side. Fingerprints (FNV-1a) are
similarity keys only — hard identity is the exact `(sender, key)` pair.

## 4. JavaScript SDK interface (`src/index.mjs`, package `stellar-praesidium` 0.2.0)

ES modules, Node ≥ 22.13.0. The entry re-exports 160 core names only
(Protect / Recover / Verify; count verified against the runtime
namespace 28 Dec 2026): core loop (`preflight`, `gatePlan`,
`recover`, `receipt`, `closedLoop`); cross-channel intent and the
obligation registry with memory/file/PostgreSQL stores; duplicate
guard and signing-authorization gate; UNKNOWN recovery state;
ledger settlement verification (single, dual, and fallback Horizon
evidence); tamper-evident receipts and hash chain; input validation;
deployment-mode and store-capability scope; the SDP reference
adapter (`createSdpReferenceAdapter`, async — always await;
compatibility example beside SDP, not a partnership). Everything else in
`src/` (REST, MCP, demo, diagnosis, reconciliation, integrations,
commercial/analytics, experiments) is internal tooling or archived
evidence, imported by path in-repo and not public API.

**Not in the browser-safe entry** (import by path): transactional stores
`src/stores/sqlite-store.mjs` (`SqliteGuardStore`),
`src/stores/postgres-store.mjs` (`PostgresGuardStore`,
`AsyncDuplicateGuard`, `withTransaction`),
`src/stores/postgres-recovery.mjs` (`PostgresRecoveryRepository`),
`src/hashchain-store.mjs` (`SqliteChainStore`, `PostgresChainStore`).
Store contract (sync and async variants): `getByKey`, `findSimilar`,
`insert`, `getByReservationId`, `settle` (bare-hash, test-only semantics),
`settleVerified`, `release`, plus guard-level `check` / `reserve` /
`markSettledVerified`. PostgreSQL stores take an injected
node-postgres-like client/pool (`query(text, params)`); `pg` is a
devDependency, not a runtime dependency — the operator supplies the
driver and credentials.

**Packaging:** `package.json` declares `main`, `types`, and an
`exports` map for `.` only (with type declarations);
`bin` exposes only `praesidium`. The `files` whitelist ships runtime
only (`src`, `bin`, `types`, `examples`) — tests, screenshots and
parity vectors stay in the repo, not the tarball. External-consumer
import of the entry point is regression-tested
(`test/package-scorecard.test.mjs`).

### TypeScript declarations (`types/praesidium.d.ts`, `ts/example.ts`)

Hand-written declarations for `stellar-praesidium` only, checked by
`npm run typecheck` (`tsc --noEmit`, strict). The core facade is
fully typed: `ObligationInput`, the `Decision` union,
`AttemptResult`/`SettlementResult`/`RecoveryResult`, the
`ObligationStore` contract, and every `PraesidiumClient` method
(`MaybePromise<...>` — always await; memory/file answer
synchronously, PostgreSQL returns promises). The wider engine
inventory keeps open record shapes deliberately. `ts/example.ts`
exercises the full typed golden path with negative checks.
**Proposed:** generate or CI-diff declarations against runtime
exports so drift fails the build.

## 5. Service interfaces

### REST (`src/rest.mjs`, internal tooling, default 8787)

Decision/read only. No sign/submit route exists. JSON bodies, 1 MiB cap
(configurable), nesting depth cap 12, secret-shaped values refused,
generic 500s (no exception text to client).

| Route | Purpose | Success / refusal |
|---|---|---|
| `GET /health` | Liveness + honest scope (custody/keys/execution statements, route list) | 200; unauthenticated |
| `POST /v1/validate` | Shape validation + GateCheck preflight (`shapeOnly` supported) | 200 / 400 with errors |
| `POST /v1/reserve` | Duplicate Guard reservation for `plan.steps[]`; **requires `Idempotency-Key` header** (same key+payload replays stored response, same key+different payload 409 `IDEMPOTENCY_CONFLICT`; concurrent same-key requests share one in-flight reservation. The idempotency record store is process-local: run one REST instance or sticky-route by key until a shared record store ships) | 200 reserved / 400 no key / 409 refused or conflict |
| `POST /v1/gate` | Final gate `verifyBeforeSigning` | 200 with `READY FOR HUMAN SIGNING` or `DRAFT — DO NOT SIGN` |
| `POST /v1/recover` | Diagnosis → unsigned recovery plan | 200 / 400 (hash-only needs SDK/CLI Horizon read) |
| `POST /v1/reconcile` | Expected vs on-chain, one-to-one | 200 |
| `POST /v1/receipt/verify` | Receipt integrity check | 200 / 422 |
| `POST /v1/settlement/verify` | Ledger-proof settlement check | 200 with `ok: proven` |

Auth: optional shared bearer credential (`PRAESIDIUM_API_KEY`), or per-tenant
keys via `createRestHandler({tenants: {id: {apiKey, guard?, rateLimit?}}})`
— each tenant gets isolated guard state and its own rate-limit bucket
(labelled 429 `scope:'tenant'`; per-IP limiting remains as an outer
layer). Tenant identity comes from the key only (`X-Tenant-Id`
mismatch = 403). Still **reference-grade, not production auth** —
deploy behind a real gateway. The server's guard is in-memory unless
the embedder injects one via `createRestHandler({guard, provider,
apiKey})` (a shared guard with tenants is refused: it would break
isolation.

### MCP (`bin/praesidium-mcp.mjs`, stdio JSON-RPC, newline-delimited)

Protocol `2024-11-05`; `initialize`, `ping`, `tools/list`, `tools/call`;
notifications ignored. Seven read/decision tools, no signing/submission/
keys: `aegis_recovery_plan`, `aegis_validate_sequences`, `aegis_receipt`,
`aegis_validate_payment`, `aegis_verify_receipt`, `aegis_reconcile`,
`aegis_verify_settlement`. Secret-shaped arguments refused
(embedded-match regex). Local stdio trust assumption: do not expose over
a network without an authenticating transport. Error messages currently
echo exception text (audit P2-4).

### CLI (`bin/`)

- `praesidium` — `check <destination> <amount> [CODE:ISSUER]`,
  `recover <txHash>`, `demo [--json]` (offline simulated, labelled),
  `rest [port]`, `verify <evidence-bundle>`, `--version`
  (`stellar-praesidium 0.2.0`). Benchmarks are archived internal
  tooling (`node scripts/benchmark.mjs cpu|network|postgres`), not a
  CLI command.
- `praesidium-verify` — standalone evidence verifier, no network:
  `<file.json|file.jsonl> [--expected-head h] [--expected-count n]
  [--network testnet|public] [--max-age-ms ms] [--now-ms ms]`.
  Exit codes: `0` VERIFIED, `1` INVALID, `3`
  INCOMPLETE/EXPIRED/UNVERIFIED, `2` usage. VERIFIED means internal
  integrity/binding/freshness only, **not** proof of payment.
- `praesidium-mcp` — MCP stdio server above.
- Rust `praesidium-kernel` — `demo`, `--version`, `verify-evidence <path|->`.
- Python `tools/verify_evidence.py` — stdlib-only read-only verifier for
  bundles/chain exports (tooling only, never in the decision path;
  canonical-JSON float caveat for non-integer chain payloads).

### Browser surfaces (`index.html`, `verify.html`, `evidence.html`)

Static pages importing production modules in-browser: simulator,
testnet-evidence viewer, evidence verification portal. Demo60/evidence
pages are presentation of the same code, not a separate trusted
service; a served page can be modified by its host — verify from a
clean clone for independent assurance.

### Ecosystem adapters (`src/integrations.mjs`; Soroban/x402 archived, not active integrations)

All unsigned handoffs: `walletAdapter({signTransaction,
networkPassphrase})` (consumes the live one-time authorization for the
exact envelope under the pinned network; forged/serialized verdicts and
duplicate signing refused; burn before wallet call),
`sorobanInvocation` (descriptor only; validates contract-id shape),
`x402RequirementToPreflight` / `x402SettleToRecovery`,
`pspBatchToPayouts` (stable idempotency key required per row) /
`pspWebhookToEvent`. Freighter/live-wallet extension path is not proven
end-to-end.

## 6. Data formats and digest domains

Canonical JSON = sorted keys, no whitespace (JS `canonicalJson`, Rust
`canonical_json`). Length-prefixed field digests use 8-byte big-endian
length + UTF-8 bytes per field. All digests SHA-256, lowercase hex.

| Format / domain | Producer → consumer | Shape / rules |
|---|---|---|
| `stellar-praesidium/evidence-bundle/v1` | `buildEvidenceBundle` (JS) / `build_evidence_bundle` (Rust) → JS/Rust/Python/browser verifiers, `praesidium-verify` | `{format, network: <passphrase>, exportedAtMs, receiptCount, headDigest, receipts: [{seq, prevDigest, chainDigest, receipt}]}`; empty bundle = INCOMPLETE, never VERIFIED; exact anchored count; monotonic issue times; future-dated (>60s skew) rejected; 100k receipt cap |
| `stellar-praesidium/evidence-jsonl/v1` | `build_evidence_jsonl` (Rust) → verifiers | Header line with format + same fields, then one entry per line |
| `stellar-praesidium/evidence-chain/v1/genesis`, `…/entry` | bundle builders/verifiers | `digestParts([domain, network])`; `digestParts([domain, network, seq, prev, receiptDigest])` |
| `stellar-praesidium/payment-receipt/v1` | `sealReceipt` / Rust `PaymentReceipt` → `verifyReceipt`, replay registry | Length-prefixed fixed field order: paymentId, sender, destination, asset, amount, memo, idempotencyKey, preflightVerdict, finalGateResult, status, transactionHash, operationIndex, ledger, ledgerVerificationResult, recoveryActions (count + items), reconciliationResult, issuedAtMs, evidenceFetchedAtMs, evidenceFreshnessMs. Closed vocabularies; status-specific proof rules (VERIFIED requires hash+index+ledger+proven+passed gate; PROPOSED must not claim tx/settlement) |
| `stellar-praesidium/chain/v1` | `exportChain` → `importAndVerifyChain`, chain stores, Python tool | `{format, exportedAtMs, length, head, chain: [{index, prevHash, hash, type, payload, atMs, expiresAtMs}]}`; entry hash = SHA256(`stellar-praesidium/chain/v1\n` + canonical(entry without hash)); genesis prev = 64 zeros |
| `stellar-praesidium/settlement-evidence/v1` | guard settle path | SHA256(domain + `\n` + canonical({binding, core})); evidence identity `(network, hash, operationIndex)` unique per reservation |
| `stellar-praesidium/recovery-receipt/v1` | PostgreSQL recovery repository | SHA256(domain + `\n` + canonical({caseId, seq, from, to, version, evidenceDigest, atMs})); version compare-and-swap transitions, action-key replay returns original receipt |
| `stellar-praesidium/recovery-audit/v1/genesis`, `…/event` | Rust recovery case | Audit-event hash chain over transitions (accepted and rejected) |
| `stellar-praesidium/plan/v2` | `planDigest` (JS guard) | SHA256(domain + `\n` + canonical(plan binding incl. network when plan carries passphrase)); reservation binding fields: network, planDigest, envelopeDigest, operationIndex, receiptDigest |
| Certificate body `v:1` | `issueCertificate` → `verifyCertificate` | `{v, certificateId, txHash, network, ledger, reservationId, asset, amount, destinationHash, status, evidenceHash, verifiedAtMs, digest}`; digest = SHA256(canonical(body)); **unsigned** — consistency only (audit P0-3) |
| Signing authorization, unsigned form (in-process only) | `verifyBeforeSigning` → `walletAdapter` | Live frozen object `{kind: 'aegis-signing-authorization', id, digest, networkPassphrase, reservationIds, steps, consumableInProcessOnly: true}` registered by identity (WeakMap); serialized copies never authorize; digest over `{v:1, networkPassphrase, sorted reservationIds, steps:[step, signer, sequenceUsed, txHash, xdrHash]}` |
| `stellar-praesidium/parity-vectors/v1` | `scripts/generate-parity-vectors.mjs` → JS + Rust harnesses | `{format, seed, generator, count: 2000, categories, cases}`; generator `--check` drift gate in CI |
| `stellar-praesidium/sample-receipt/v1` | docs sample | Wrapper `{format, note, network, reservationId, horizon, explorer, receipt}` around a sealed receipt |
| Testnet evidence docs | `demo/testnet-demo*.mjs` → docs/TESTNET-EVIDENCE*.json | Scenarios with real testnet hashes where a tx was involved; local/simulated parts labelled per scenario; hash-chain head anchored on Soroban testnet (below) |
| Validation run report | `scripts/validate.mjs` → `validation-report.json` | `{kind: 'stellar-praesidium/validation-run', commit, at, reviewer, independent: false, results}`; operator-run until published by someone else |

Shared state vocabularies (identical JS/Rust, parity-tested): risk
`GO/RISKY/WILL_FAIL/UNVERIFIED` with precedence FAIL > UNVERIFIED >
RISKY > GO; lifecycle `DRAFT, VALIDATED, RESERVED, READY_TO_SIGN,
SIGNED_BY_OPERATOR, SUBMITTED, PENDING, SETTLED, FAILED, UNKNOWN,
RECOVERY, EXPIRED, RELEASED`; submission `NOT_SUBMITTED, SUBMITTED,
PENDING, CONFIRMED, FAILED, UNKNOWN` (terminal: CONFIRMED, FAILED);
receipt `PROPOSED, EXECUTED, VERIFIED, FAILED, UNKNOWN`; verifier
`VERIFIED, INVALID, INCOMPLETE, EXPIRED, UNVERIFIED`; firewall decision
`ALLOW, DENY, HOLD, UNKNOWN, REAPPROVAL_REQUIRED`; networks `public` /
`testnet` bound to their exact passphrases (custom passphrases rejected
unless explicitly allowed in shape validation).

## 7. Persistence interfaces

**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.

| Backend | Guarantee | Scope |
|---|---|---|
| Memory (`MemoryGuardStore`, Rust `DuplicateGuard`) | Single-process atomicity | Library/demo only |
| File (`FileGuardStore`) | Single-host, crash-aware save/restore | Local dev only |
| SQLite (`SqliteGuardStore`, `SqliteChainStore`; WAL, `synchronous=FULL`, `BEGIN IMMEDIATE`, busy-timeout) | `UNIQUE(sender, idempotency_key)`, evidence-identity unique index, chain append under write lock | Multi-process on one host/shared volume; **not** multi-host (no NFS/SMB) |
| PostgreSQL JS (`PostgresGuardStore`, `PostgresChainStore`, `PostgresRecoveryRepository`) | Unique arbiters + advisory xact locks + conditional transitions + `UNIQUE(prev_hash)` chain + recovery version CAS | One PostgreSQL server, multi-client/multi-process (CI-proven to 200-client races); failover/replication operator-validated, not claimed |
| PostgreSQL Rust (`PgGuardStore`, feature `postgres`) | Same arbiters; verified settlement in one transaction (`FOR UPDATE` + exact evidence match) | Same as above; separate schema/table names from JS backend |

Reservation record: `{reservationId, storeKey, sender, idempotencyKey,
fingerprint, status: reserved|settled, payout, reservedBy, reservedAt,
expiresAt, binding?, hash?, settlement?}`; default TTL 24h
(`ttlMs: null` = no expiry); expired *reserved* records stop blocking,
*settled* records never expire and can never be released. Recovery case:
`{caseId, payout, state, version, reissueCount, …}` + append-only audit
rows hash-chained per case. All SQL is parameterized (audit §6);
schema creation is idempotent and advisory-lock serialized.

## 8. External dependencies as interfaces

- **Horizon** (read-only): `GET /transactions/{hash}`,
  `GET /transactions/{hash}/operations` (paginated, origin-pinned,
  completeness-checked in settlement fetch), `GET /accounts/{id}`.
  Public `https://horizon.stellar.org`, testnet
  `https://horizon-testnet.stellar.org`. Errors/timeouts/404 are
  distinguished in evidence paths (unknown ≠ missing ≠ exists);
  freshness bounded by max-age (settlement evidence 10 min). No
  submission interface is used. Single-source trust is a known residual
  (audit P1-5).
- **GateCheck** (`stellar-gatecheck` 2.1.7): `gatecheckOne`,
  `HorizonProvider`, `buildRepairPlan` — preflight verdict + unsigned
  repair. Praesidium normalizes `WILL_FAIL` → `WILL FAIL` for receipts.
- **Stellar SDK** (`@stellar/stellar-sdk` 17.4.0): XDR parse/build,
  StrKey, network passphrases, Soroban RPC in deploy script only.
  `axios` pinned via npm override — review on SDK upgrades.
- **Archived Soroban anchor contract** (not an active product surface; `contracts/praesidium-anchor/`, soroban-sdk
  26, **testnet only**): `__constructor(submitter)`,
  `anchor(submitter, evidence_hash: BytesN<32>, network: Symbol) ->
  AnchorRecord` (first-write-wins, duplicate/zero-hash/unauthorized
  rejected with codes 2/3/1, emits `("anchor", hash)` event),
  `get` / `has` / `count` / `submitter`,
  `set_submitter(current, new)` rotation. Deployed instance
  `CACBB7KUJKL4H35I62ZIMQ6UGHADGXKEC7RNZSMH2EQ5RS4BHMQ77UGB` anchors the
  TESTNET-EVIDENCE-10 chain head; deployer key was ephemeral and
  discarded, so that instance is frozen at one anchor. An anchor proves
  commitment, not correctness; the network label is submitter-asserted.
  Deploy via `scripts/deploy-praesidium-anchor.mjs` (testnet passphrase
  pinned; optional env `PRAESIDIUM_ANCHOR_SECRET`, `PRAESIDIUM_ANCHOR_WASM`,
  `PRAESIDIUM_EVIDENCE_HASH`, `PRAESIDIUM_NETWORK_CONTEXT`, `PRAESIDIUM_RPC_URL`).
- **Environment interface:** `PRAESIDIUM_API_KEY` (REST token), `PORT`,
  `PRAESIDIUM_PG_URL` + `PRAESIDIUM_PG_REQUIRE` (tests/CI; require = missing URL is
  a hard failure, never a silent skip), `PRAESIDIUM_REVIEWER` (validation report reviewer name; legacy
  anchor vars above. No other env configuration; no config
  files.

## 8b. Internal-only modules — NOT public exports (corrected 28 Dec 2026)

An earlier revision of this section wrongly claimed the names below
were exported from `src/index.mjs` and declared in
`types/praesidium.d.ts`. They are not: verified against the runtime
namespace of `src/index.mjs` (160 core names, none of these), and
`package.json`'s `files` whitelist explicitly excludes `src/internal`
(`"!src/internal"`), so they are not even in the published tarball.
In-repo tests and demos import them by relative path; external
consumers must not depend on them, and no compatibility is promised.

- `runDistributed2Sweep(opts)` / `classifyDistributedOutcome(result)` /
  `formatDistributed2Markdown(report)` (`src/internal/distributed2.mjs`):
  deterministic simulation sweep, outcome RECOVERED/HELD_SAFE/VIOLATION
  per run, invariant gate in `report.ok`. Simulation-labelled in every
  report; internal evidence tooling only.
- `runSentinelOutcomes({variantsPerClass})` /
  `formatSentinelOutcomesMarkdown(report)`
  (`src/internal/sentinel-outcomes.mjs`): labelled corpus confusion
  counts; `falseAllow` is the gated dangerous error. Internal only.
- `verifyPublicVerificationPackageStaged(json, opts)` /
  `verifyPublicVerificationPackageStagedAsync` / `PROOF_STAGES`
  (`src/internal/proof-network.mjs`): 8 stages;
  `anchored`/`trustLevel` never upgrade an unanchored or
  signature-unverified package. Internal only.
- `validateApiKey(apiKey)` (`src/rest.mjs`): internal REST tooling, not
  re-exported from the entry. Throws on a present-but-invalid key
  (empty/whitespace/non-string) so auth is never silently disabled;
  `null`/`undefined` means auth explicitly off (documented, gateway
  required). REST auth is checked before body parsing on the wire and
  401 carries `code: "UNAUTHORIZED"` + `WWW-Authenticate: Bearer`.
- `checkClaimConsistency(docs)` (`src/claim-consistency.mjs`):
  cross-document headline/limit gate used by the test suite and the
  docs-consistency tooling. Internal only.

The same applies to the other `src/internal/*` modules and to
non-entry `src/*.mjs` modules (REST, MCP, integrations, commercial/
analytics, experiments): imported by path in-repo, not public API
(§4). The public surface is exactly the `src/index.mjs` re-exports
plus the packaged `praesidium` bin; `exports` exposes only `.` and
`./package.json`.

## 9. Known interface gaps (current state, 28 Dec 2026)

1. **No external validation of any interface:** pilot 0, independent
   reviewer 0, security audit 0. Every interface above is
   operator-run/testnet evidence only; the package is not published
   on npm and is not production-ready.
2. **Packaging is entry-only by design:** `exports` exposes `.` and
   `./package.json`; `bin` ships only `praesidium`
   (`praesidium-verify` / `praesidium-mcp` exist in-repo but are not
   packaged bins). Transactional stores (§4) are import-by-path
   in-repo; external consumers get the obligation stores re-exported
   from the entry (`Memory/File/PostgresObligationStore`).
3. **Authenticity is not proven by receipts/passports:** integrity is
   hash-verifiable, origin stays `AUTHENTICITY_UNVERIFIED` unless an
   external anchor/issuer key is pinned out-of-band. Actor/tenant
   identity strings are caller-asserted; REST tenant identity comes
   from the API key only, and REST auth is reference-grade — deploy
   behind a real gateway (§5).
4. **Signing authorization scope is bounded:** in-memory unsigned
   authorization is single-process only; file-backed signed
   authorization/burn registry is one host/shared filesystem;
   PostgreSQL-backed is shared across hosts on the same database.
   None of this is proof of production HA, and no authorization
   crosses to a signer that does not consume it through the gate.
5. **Settlement proof covers classic `payment` operations only;**
   path-payment and create-account payouts cannot reach proven
   settlement through the current verifier and stay UNKNOWN/HOLD
   rather than being guessed.
6. **Horizon is trusted ledger evidence.** Dual-source and
   stale-cache-labelled fallback exist, but a single Horizon source
   answering consistently wrong data is a residual trust assumption;
   stale evidence is labelled `UNVERIFIED_STALE_CACHE`, never a
   fresh pass.
7. **JS and Rust PostgreSQL schemas use different table names;**
   backends are not interchangeable against one database (§2).
   Shared-PostgreSQL coordination is one database primary — failover,
   replication and backup/restore are operator-validated, not
   claimed (see [../LIMITATIONS.md](../LIMITATIONS.md)).
8. **Strict deployment mode is opt-in:** the unconfigured default is
   permissive `single-operator` (warned on every evaluation).
   Production must explicitly configure strict/multi-operator mode
   (`PRAESIDIUM_DEPLOYMENT_MODE=strict` or
   `PRAESIDIUM_STRICT_DEFAULT=1`, with
   `assertProductionDeployment()` at startup) or startup refuses
   when production is declared — see QUICKSTART §5.
9. **Archived surfaces are not interfaces:** Soroban anchoring, x402,
   auto-failover and the other `docs/archive/` material are
   historical evidence, not active product surfaces; nothing in
   §8b or the archive may be cited as a shipped integration.

*End. When an interface changes, update this file in the same change —
an undocumented interface change is a breaking change.*

Signing scope (A/B/C): A. In-memory unsigned authorization is single-process only. B. File-backed signed authorization and the file burn registry are cross-process on one host/shared filesystem, not multi-host. C. PostgreSQL-backed signed authorization and the PostgreSQL burn registry are shared across hosts using the same PostgreSQL database; this is not proof of production HA.
