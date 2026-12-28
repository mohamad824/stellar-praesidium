# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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
