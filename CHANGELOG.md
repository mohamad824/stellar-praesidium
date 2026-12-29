# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

## 29 Dec 2026 — BUIDL submitted; stale draft removed
Stellar Praesidium submitted to Stellar Hacks: Full Orbit
(https://dorahacks.io/build/57355, video
https://youtu.be/bFuG7YZXGG8) with logo and four screenshots.
Post-submit sweep deleted the now-stale pre-submission draft
(`docs/BUIDL-DRAFT.md`, retained in git history) and its INDEX
references; active documents 34 -> 33. Re-audit found no other
dead or duplicate tracked files safe to remove: the one exact
duplicate (`sample-evidence-bundle.json`) is the deliberate
independent-validation fixture, and everything else is
referenced, manifest-locked evidence, or test-bound. No
evidence artifact, test, or product behavior removed. Pilot 0,
reviewer 0, not production-ready.

## 29 Dec 2026 — SBOM regenerated; last stale screenshots removed
`docs/sbom.cdx.json` regenerated with Syft 1.58.0 from a clean
checkout (404 components: npm, Rust kernel + fuzz, Soroban anchor
contract, GitHub Actions) replacing the stale 25 Dec inventory
(Soroban SDK 26 -> 30); SECURITY.md now references it as supply-
chain inventory, not an audit, and `docs/SHA256SUMS` pins its hash
with the lockfiles. Second stale-file sweep deleted the four
unreferenced judge-audit iteration screenshots in `docs/ux/`
(kept: the four BUIDL-shortlisted shots). Everything else audited
is referenced, manifest-locked evidence, or test-bound; no
evidence artifact, test, or product behavior removed.

## 29 Dec 2026 — Deletion audit: iteration screenshots and dead surfaces removed
Removed 102 unreferenced iteration screenshots from `docs/ux/`
(kept the four BUIDL-shortlisted shots and the latest judge-audit
set), the stale dashboard preview, three unreferenced 25 Dec
result JSONs, two unreferenced example receipt bundles, and four
dead demo/script surfaces (`demo/bench.mjs`,
`demo/distributed2-outcomes.mjs`,
`scripts/demo-stellar-integration.mjs`,
`scripts/demo-ecosystem-90.mjs`) whose functions are covered by
retained demos and tests. No evidence artifact, test, or product
behavior removed; git history retains the deleted files.
`docs/SHA256SUMS` package.json hash refreshed.

## 28 Dec 2026 — Judge audit: one proof path, shadow replay step 2
Dashboard/index/judge/README/Judge Guide now share one canonical
3-step judge proof path: guided demo (mechanism) -> shadow replay
on the operator's own CSV (value, ±1 minute, local-only) ->
`RIVF_SEED=<your-own-seed> ./verify.sh` (evidence). Competing
"one command" claims demoted to deeper checks; offline demo no
longer reads as contacting Horizon; author-seed verify no longer
dresses as independent review. JS 824 pass / 0 fail / 35 skipped;
Rust 65 pass. Pilot 0, reviewer 0, not production-ready.

## 28 Dec 2026 — Master Top5: settlement replay, tenant isolation, bound labels
Master top-5 audit defects closed with 12 new regression tests
(`test/master-top5-20261228.test.mjs`): settlement evidence that
predates the reservation (or is undated, or carries the wrong
recorded hash) never settles; REST tenant isolation refuses an
identical guard/store/file across tenants; `applicationId`
namespace is enforced explicitly with `intentId` unchanged; a
fenced node cannot adopt or write at its fencing token; store
returns are deep clones, never mutable references; the gate
compares normalized `memoType` for legacy records; a future
tracker clock cannot manufacture FAILED; Horizon fallback mixed
404+timeout is UNKNOWN and JSON null never throws; verifiers
return INVALID on hostile input, never throw; a truncated chain
with an edited head is UNANCHORED, not ok; MATCHED / SUCCESS /
VERIFIED labels require bound hash + ledger + network + terms.
JS 818 pass / 0 fail / 35 skipped; Rust 65 pass. Pilot 0,
reviewer 0, audit 0, not production-ready.
