# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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

## 28 Dec 2026 — Audit improvements: safety paths, UI focus, docs gate
Three-way audit (technical/UI/documentation) found and fixed real
weaknesses: maxTime=0 no longer classified FAILED/safe-to-retry;
signing authorization capped by reservation/envelope expiry;
claimable-balance gate + settlement work end to end; muxed
destination binds exactly; guard check() read-only outside the
lock; ambiguous obligation identity refused; recovery planner
reissues per operation source and surfaces failed non-payment
operations for manual review. UI: stage contrast AA, drawer focus
inert + dialog-owned Escape, simulation labelling, skip links,
keyboard-scrollable tables. Docs gate now covers judge-path
documents and rejects spliced full-commit hashes; validation pair
regenerated anchor-bound. JS 746 pass / 0 fail / 35 skipped; Rust 65.

## 28 Dec 2026 — Collapsible left sidebar with hamburger
Dashboard section tabs (Overview/Guided Demo/Activity/Evidence), the
SIMULATION badge, and the theme toggle moved from the topbar into the
left sidebar. The three-line hamburger at top-left opens/closes the
sidebar on desktop and mobile (mobile: drawer + backdrop, starts
closed; Esc/backdrop/link closes). Light theme remains primary.
JS 737 pass / 0 fail / 35 skipped; Rust 65.

## 28 Dec 2026 — Enterprise dashboard: Tier 1 dominant, Tier 2 support
Sidebar (Core/Operations/Evidence/System) + topbar tabs; three large
Tier 1 PROTECT/RECOVER/VERIFY panels; Tier 2 operational support cards;
operations summary and status chart computed from the labelled demo
dataset (SIMULATION, no production analytics claimed). Light theme
remains primary. Presentation only.
JS 736 pass / 0 fail / 35 skipped; Rust 65.

## 28 Dec 2026 — Light theme primary, dashboard on new UI/UX
Light theme is now the default on every page (dark opt-in via toggle);
judge, live, verify, and start migrated from inline dark styles to the
shared design system. Dashboard hero uses the new benefit cards with
direct Protect/Recover/Verify actions. Presentation only.
JS 734 pass / 0 fail / 35 skipped; Rust 65.
