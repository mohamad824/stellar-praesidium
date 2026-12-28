# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

## 28 Dec 2026 — Massive upgrade: settled-reissue double-pay closed
Three-direction audit found the largest remaining defects, all
closed with 7 new regression tests
(`test/massive-upgrade-20261228.test.mjs`): a settled or
evidence-inconsistent diagnosis no longer produces a reissue plan
(healthy operations only reissue after a proven sibling failure),
recovery payments carry `recovery:<hash>:<index>` idempotency keys;
memo type+value is bound end to end (diagnosis → planner →
signing gate → SDP adapter `stellar_memo_type`), never downgraded
to text; submission classifier requires a 64-hex hash + positive
ledger for CONFIRMED/FAILED and rejects negative expiry grace;
simulator and signing gate refuse unknown actions; claimable
predicate must be exactly unconditional. Judge P0s fixed: receipt
chain verifies across a second reference (was INVALID), UNKNOWN/
SETTLE feedback renders in the Protect panel, empty chain is not
"verified", judge/verify/live share the branded topnav with a demo
CTA in the first viewport, try-it links point at Protect, verify
samples labelled historical/EXPIRED with a plain-language summary.
Market: BUIDL submission draft + 72s video script prepared
(`docs/BUIDL-DRAFT.md`, NOT submitted, video held), one labelled
integration-time target everywhere, validation-vs-paid beachhead
table, SDP `external_payment_id`/PENDING credited, identity and
Rust/JS roles synchronized in INDEPENDENT-VALIDATION. JS 806 pass /
0 fail / 35 skipped; Rust 65 pass. Pilot 0, reviewer 0, audit 0,
WTP unmeasured — unchanged.

## 28 Dec 2026 — Dashboard simplification: one dashboard, three pillars
Sidebar is exactly Overview / Protect / Recover / Verify. Removed from
the dashboard: Tier 2 operational-support section, operations summary
and status chart, batch section, duplicate guided scenario, backend
API-key connect surface, system-status cards, Integrations/Security/
Settings sections, duplicate section tabs, and the payout-hero/channel
duplication (guided demo + recent activity now sit in Overview; engine
try-it + Protect form in Protect; UNKNOWN investigation in Recover;
receipt verification + recorded testnet evidence in Verify). Attack
the gate and Shadow replay are demoted to collapsed operator/advanced
panels — backend, API, and tests retained; no feature added. Other
pages no longer link to removed dashboard anchors. Light theme remains
primary. JS 799 pass / 0 fail / 35 skipped; Rust 65 pass. Pilot 0,
reviewer 0, audit 0, WTP unmeasured — unchanged.

## 28 Dec 2026 — Master upgrade: settlement uniqueness + fail-closed evidence
Three-direction audit (technical / judge / market-docs) reproduced
15 defect classes, all closed with 16 new regression tests
(`test/master-upgrade-20261228.test.mjs`): one ledger operation now
settles exactly one obligation (hash+operation-index uniqueness in
memory/file/PostgreSQL stores, second settlement refused UNKNOWN);
malformed obligations and passports fail closed instead of ALLOW /
throw; submission tracker and recovery autopilot no longer accept
caller-overridden maxTime or non-boolean success flags; secret-shaped
material is refused and never persisted by the guard; REST fee cap
is server-side only and caller-supplied settlement evidence returns
CALLER_ASSERTED, never proven; payment-intent settlement requires a
valid signature from a trusted key; Horizon timeouts cover the body
read; receipts reject garbage hashes, over-int64 amounts and
freshness windows over 24h (JS+Rust); recovery preconditions require
fresh timestamps and fee headroom; absence proofs require an
observation timestamp; diagnosis trusts result XDR over the Horizon
flag; batch reconciliation never matches on amount alone; unsigned
envelopes are capped at 24h so they cannot outlive a reservation
lease. Market/docs: outreach status corrected everywhere
(introductory outreach 25 Dec, zero replies as of 26 Dec;
shadow-replay follow-up sent 28 Dec to 8 operators, no reply
recorded as of the 28 Dec check; pilot 0) with a semantic docs
gate; PILOT-KIT ask moved to the reachable SDP/anchor beachhead;
THREAT-MODEL refreshed (T15-T19); INTEGRATION archived surfaces
labelled; CLAIMS gained cross-channel/shadow-replay/batch rows;
skipped-test composition stated exactly; enterprise RBAC/retention
qualified as internal not-yet-wired; second ROI calculator deleted.
JS 799 pass / 0 fail / 35 skipped locally; Rust 65 pass. Pilot 0,
reviewer 0, audit 0, WTP unmeasured — unchanged.

## 28 Dec 2026 — Big-impact audit sweep: false-settlement paths closed
Three-direction audit (technical / judge experience / market-docs)
found real defects, all closed: muxed destination/sender no longer
settles a plain obligation in verifySettlement; reconcileBatch
detects two identical operations under one transaction hash as
DUPLICATED (dedupe is hash+operation), issued-asset XLM is not
native, muxed rows do not match plain obligations; one Horizon 404
inside a 120s ingest-grace window past maxTime is UNKNOWN, never
FAILED/safe-to-retry, and the detector rejects malformed records
and wrong hashes; file stores fail closed if the store file
disappears after startup, stale locks are stolen, saves fsync;
PostgreSQL guard validates payout shape like the sync guard and
AsyncDuplicateGuard only earns the postgres-shared brand over a real
PostgresGuardStore; a thrown REST reserve no longer wedges the
idempotency key. Judge contradictions unified: outreach status one
sentence everywhere, judge.html demo described as the real four
stages, scope of protection stated under the README headline,
second ROI model removed from the pilot kit, start.html reference
wording corrected (retries reuse the same reference).
JS 789 pass / 0 fail / 35 skipped; Rust 65. Pilot 0, reviewer 0,
not production-ready.

## 28 Dec 2026 — Operator scenario + SDP baseline; audit defects closed
Zul order package. A realistic operator payout scenario is now
validated end to end across the pillars in one test (batch gate
blocks duplicate/conflict rows -> cross-channel one ALLOW ->
UNKNOWN held + exception queue -> reconciliation MATCHED -> sealed
audit export verifies -> passport; SIMULATION, pilot 0). The SDP
reference adapter is public typed API and async-safe on
Promise-returning (PostgreSQL-shaped) stores: ALLOW once, DUPLICATE
on re-presentation, CONFLICT on changed amount, SDP status never
proof. demo:60 now narrates PROBLEM -> PROTECT (prevention) ->
RECOVER (recovery) -> VERIFY (evidence). Five audit defects closed:
REST idempotency race (concurrent same-key different-payload both
reserved), reconciler false settlement (string "false" flag, NaN
amounts, float stroop collapse), operator-batch duplicate slipping
through amount reformatting ("1.0" vs "1.00"), audit-export secret
scrub (secret-shaped values + CSV formula injection, format v2),
shadow replay counting a proven-failed retry as a prevented
duplicate (plus Excel BOM / duplicate-header handling). Claims
realigned: verify-judge-e2e restored (11/11 recorded hashes
dual-corroborated live, SDF + Tatum), judge.html x402/Soroban
marked archived, outreach status corrected (sent 25 Dec, zero
replies), export count 160 verified, broken tarball bin excluded,
clean-room tarball install + quickstart in CI.
JS 783 pass / 0 fail / 35 skipped; Rust 65. Pilot 0, reviewer 0,
audit 0, WTP unmeasured — unchanged.
