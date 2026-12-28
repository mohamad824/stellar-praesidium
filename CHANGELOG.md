# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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

## 28 Dec 2026 — Shadow replay promoted to core, local-only in browser
Adoption without integration: the operator-dataset replay moved out
of internal tooling (`src/internal/pilot-dataset.mjs` deleted) into
core `src/shadow-replay.mjs` — browser-safe, public typed API
(`parseShadowReplayCsv` / `runShadowReplay` /
`verifyShadowReplayReport`). New dashboard **Shadow replay** panel:
paste or open your own payout-attempt CSV and the production guard
replays it in the browser tab only (no upload, no storage, secret
keys refused), before vs after, sealed JSON/Markdown report
downloadable. Operator-supplied data, not a pilot; blocked exposure
is not savings; pilot 0. Bug fixed on the way: monetary exposure no
longer rounds to 2 decimals (1 stroop was reported as 0).
JS 776 pass / 0 fail / 35 skipped; Rust 65. Pilot 0, reviewer 0,
audit 0, WTP unmeasured — unchanged.

## 28 Dec 2026 — Judge path unified on core engine; attack panel; honest market fit
Every judge surface now decides through the same core cross-channel
engine: `npm run demo:60` stage 2 is `PraesidiumClient.evaluateAttempt`
(API ALLOW, worker+manual DUPLICATE, changed amount CONFLICT, receipt
chain verified) instead of the old guard/fixture path; the homepage
60-second flow and compare.html's Praesidium column run the production
engine in the browser (SDP/Horizon columns labelled illustration; the
static "Difference proven" script is deleted). New dashboard panel
"Attack the gate": race 24 channels → exactly 1 ALLOW, one-stroop
change → CONFLICT, next-month reference → ALLOW, other tenant → ALLOW,
cancel-then-resubmit → CONFLICT, all REAL ENGINE · SIMULATION payment.
Developer adoption: `examples/quickstart.mjs` golden path
(`npm run example`), QUICKSTART states honestly the package is not on
npm yet (git install), typed core facade in `types/praesidium.d.ts`
(ObligationInput, Decision union, ObligationStore, always-await),
new `cancelAttempt`, and evidence passports now verify after a
CONFLICT receipt. Market fit made honest: one ROI model with the
zero-benefit case first (second model and its $69,825 high case
deleted), MRR table and Enterprise tier deleted, APQC demoted to a
footnote, mainnet scan relabelled not-a-rate, reachable beachhead
(SDP batch operators / anchors, none contacted), build-vs-buy table,
small bottom-up sizing labelled ASSUMPTION. INTERFACES/ARCHITECTURE
framing fixed to three pillars, JS runs / Rust referees.
JS 768 pass / 0 fail / 35 skipped; Rust 65. Pilot 0, reviewer 0,
audit 0, WTP unmeasured — unchanged.

## 28 Dec 2026 — Real-engine browser demo; simulation classifier removed
The dashboard guided demo and Protect form now run the production
`PraesidiumClient` (in-memory store) in the browser: press API /
Worker retry / Manual resend in any order on seller-1048-june
250.00 USDC — ALLOW once, DUPLICATE, CONFLICT on changed amount,
UNKNOWN held fail-closed, SETTLED via simulated ledger evidence
through the real VERIFY path, hash-chained receipts verifiable and
tamper-rejected in front of the judge. Labelled REAL ENGINE ·
SIMULATION payment — no money moves. Deleted: the separate demo
classifier and the hardcoded activity dataset (rows now generated
by running the engine). Core split browser-safe (file/PostgreSQL
stores Node-only; WebCrypto claim ids); new
`PraesidiumClient.evaluateAttempt` for re-presented channel
attempts. Fresh REAL TESTNET OPERATOR-RUN E2E 28 Dec: ledger
6483203, tx `242e4a52…45ca2`, settled exactly once, unguarded
control arm double-paid. JS 755 pass / 0 fail / 35 skipped;
Rust 65. Pilot 0, reviewer 0, audit 0 — unchanged.

