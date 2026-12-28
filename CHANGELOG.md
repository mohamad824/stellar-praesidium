# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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

## 28 Dec 2026 — Professional UI/UX redesign
Concise hero ("Protect Every Stellar Payout."), one primary CTA
(Explore Live Demo), three benefit cards, compact nav with clear
active state, Payment Evidence page with its own identity and
separated REAL TESTNET / DEMO SIMULATION labels, shared light/dark
theme across design-system pages. Presentation only; no logic change.
JS 733 pass / 0 fail / 35 skipped; Rust 65.
## 28 Dec 2026 — One judge reading path, cross-channel demo perfected
README and INDEX now state the identical seven-document judge path
in the same order. `npm run demo:channels` shows one payout arriving
via API, worker retry, and manual resend, with exactly one execution
permission (ALLOW / DUPLICATE / DUPLICATE), then CONFLICT, UNKNOWN
held, ledger evidence, SETTLED once. JS 730 pass / 0 fail / 35 skipped.
