# Presentation consistency: four steps, three pillars — 27 Dec 2026

<!-- docs-consistency: v1
status: current
commit: e314eea
timestamp: 2026-12-26T21:20:00Z
reproduction: npm test && node scripts/docs-consistency.mjs
result: JS 622 pass / 0 fail / 31 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

1. **Same workflow everywhere.** README, judge.html, dashboard.html,
   DEMO.md, and index.html now state the identical line: VALIDATE →
   PROTECT → RECOVER → VERIFY, four workflow steps, three pillars —
   VALIDATE is step 1 inside PROTECT, not a fourth pillar. Two older
   assertions that forbade the four-step string on judge surfaces were
   updated to the new instruction, documented in the tests.
2. **One transaction, end to end.** The dashboard guided scenario and
   DEMO.md follow a single payout (`seller-1048-june`, 250.00 USDC,
   SIMULATION) through VALIDATE (real StrKey checksum) → PROTECT
   (duplicate blocked before signing; typo'd address fails checksum)
   → RECOVER (UNKNOWN investigated, never blindly resent) → VERIFY
   (simulated evidence; real counterpart is the REAL TESTNET Horizon
   investigation and checkable testnet hashes).
3. **Market evidence surfaced honestly.** README and judge.html link
   docs/MARKET-NEED-EVIDENCE.md: operator problem, financial impact
   (SDP $4.2M YTD, APQC 1.5% duplicate-or-erroneous benchmark,
   94–205 payout-class mainnet failures per 5,000 scanned), and usage
   results as they are — operator-run tests, pilot 0,
   willingness-to-pay unmeasured.
4. **Security clarity.** Evidence classes separated on every surface:
   SIMULATION (labelled fixtures, no real payment) · CI (automated
   suites incl. PostgreSQL, not production readiness) · REAL TESTNET
   (operator-run, hash-checkable) · PRODUCTION (none yet, pilot 0,
   no production HA claimed).
5. **Complexity reduced.** Three benefits remain the whole front
   door; internal engines stay in technical documentation.

Screenshots verified visually: docs/ux/presentation-dashboard-1280.png,
docs/ux/presentation-judge-390.png. Regression:
test/presentation-consistency.test.mjs. Video held, BUIDL not submitted.
