# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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

## 28 Dec 2026 — Master upgrade: pillar hardening from audit
Strict canonical JSON for evidence hashing (NaN/Infinity/Date/undefined
no longer collide with null/{}), decision receipts refuse malformed
fields, non-finite clocks refuse before any claim, and the evidence
timeline reports UNKNOWN on contradictory or unbound ledger evidence
instead of SUCCESS. JS 730 pass / 0 fail / 35 skipped; Rust 65.

## 28 Dec 2026 — Documentation reduction to judge/technical/evidence/archive
Market, commercial, innovation, onboarding, and pilot documents each
merged into one authoritative document (MARKET-FIT,
INNOVATION-DIFFERENTIATION, OPERATOR, PILOT-KIT); benchmark, x402,
and Soroban records archived as historical evidence in
`docs/archive/`; unused documents deleted. README, evidence, and
security documents retained. Index: `docs/INDEX.md`.

## 28 Dec 2026 — Technical UI/UX repair
Dead dashboard interaction and browser module-graph failures fixed;
zero horizontal overflow at 360/390/768/1280 px on all pages;
accessibility pass (skip links, 44 px targets, progressbar ARIA).

