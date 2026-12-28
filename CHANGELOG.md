# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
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

## 28 Dec 2026 — Five weaknesses: execution boundary, reproduction, reading path
Exactly-once wording bounded everywhere: at most one execution
permission per tenant + obligation (stable business reference),
only for attempts through the gate against the same shared store —
not a network-wide guarantee; manual/outside-gate payments, new
references, and separate stores are outside it; UNKNOWN is not
FAILED. Integration golden path now self-checking
(`npm run example`: ALLOW, DUPLICATE, CONFLICT, UNKNOWN held,
VERIFIED receipt-bound, passport integrity) with examples/README;
independent-reproduction package one command
(`independent-validation/reproduce.sh`) + result template, reviewer
still 0. Shadow-replay operator ask unchanged; Palremit replied
'No' 28 Dec 2026 at 16:01, pilot 0, no follow-up to Palremit.
Documentation: one seven-document reading path locked by gate;
everything else reference or archive. JS 806 pass / 0 fail /
35 skipped; Rust 65 pass. Pilot 0, reviewer 0, audit 0.

