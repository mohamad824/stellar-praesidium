# Changelog — Stellar Praesidium

Five most recent updates. Full history: git log. Product workflow
throughout: **PROTECT → RECOVER → VERIFY**. Pilot 0, independent
reviewer 0, not production-ready.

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

## 28 Dec 2026 — Batch assurance inside the three pillars
Batch safety gate (PROTECT), evidence timeline and exception queue
(RECOVER), batch reconciliation and audit export (VERIFY), with
duplicate detection without ledger obligation ids, CSV hash binding,
typed memo binding, and a PostgreSQL-persistent exception queue.

## 27–28 Dec 2026 — Hard scope reduction
x402/MPP/Soroban/ROI/analytics/autopilot/failover/benchmark surfaces
removed from UI, public API, and npm scripts (8 scripts remain);
16 experimental modules moved to internal tooling; public API
reduced to the Protect/Recover/Verify core; Aegis identity removed
from product surfaces (protocol identifiers retained for evidence
compatibility).

## 27 Dec 2026 — Cross-channel intent protection hardened
PostgreSQL cross-instance exactly-one claim, Rust–JavaScript parity
by shared fixtures, UNKNOWN fail-closed recovery, exact-stroop
ledger verification, tamper-evident receipts.
