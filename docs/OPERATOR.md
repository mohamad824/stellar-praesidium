# Operator journey — CSV to verified settlement

<!-- docs-consistency: v1
status: current
commit: b108f3d
timestamp: 2026-12-28T20:15:00+07:00
reproduction: node scripts/operator-batch.mjs -- payouts.csv --sender G... --out operator-out
result: operator CLI shipped at anchor b108f3d; JS 824 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

One command (read-only Horizon testnet evidence by default):

```bash
npm ci
node scripts/operator-batch.mjs -- payouts.csv --sender G... --out operator-out
```

Offline (no account states — verdict stays `DRAFT_DO_NOT_SIGN`, fail-closed):

```bash
node scripts/operator-batch.mjs -- payouts.csv --sender G... --offline --sequence 123 --out operator-out
```

## CSV format

Required columns: `destination,amount`. Optional: `id,asset,issuer,memo,idempotency_key,sender`.
Text memo ≤ 28 bytes. Non-native asset requires `issuer`. Every row should
carry a stable `idempotency_key` — rows without one are never signable.

## Risk classes — what to do

- `SAFE` — no deterministic rule fired on supplied evidence; not a guarantee.
- `WARNING` — operator review (large amount, unfunded destination). Duplicate
  intent and missing idempotency key are WARNING but **not signable**.
- `BLOCKED` — fix the row (invalid destination/sender/issuer, memo too long,
  duplicate request, missing trustline). Excluded from unsigned XDR.
- `UNVERIFIED` — evidence missing/stale. Excluded; rerun with fresh evidence.

## Output

`operator-out/operator-report.md` + `operator-report.json`: risk summary,
per-row findings (rule, reason, ledger, timestamp), reservations, final-gate
verdict, unsigned XDR per ≤100-payment chunk. Praesidium never signs or
submits — review the XDR, sign with your signer, submit, then reconcile by
tx hash. An uncertain outcome is UNKNOWN — unproven, not FAILED:
investigate by hash, never blindly reissue. **Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it. Export the report JSON as batch evidence.

Pilot count today: 0. Self-service dry run: `node scripts/pilot.mjs`.

## Onboarding checklist (merged 28 Dec 2026)

1. Run the 60-second demo; confirm PROTECT → RECOVER → VERIFY.
2. Integrate the SDK beside the existing signer; Praesidium never holds
   keys or submits.
3. Register obligations with tenant + business reference.
4. Route API, worker, and manual retries through `authorizeAttempt`.
5. Work the UNKNOWN queue from ledger evidence.
6. Export the audit report and verify receipts offline.
Checklist: PostgreSQL for multi-instance, policy profile chosen,
retention set, webhook receiver authenticated, pilot metrics agreed.

## Developer adoption — beachhead, evaluation, roadmap (merged 28 Dec 2026)

**Primary segment:** marketplace payout operators on Stellar —
recurring bulk seller payments, several retry paths, real duplicate
exposure. **First reachable design partner (beachhead):** a batch
disbursement operator already on Stellar (the SDP operator class)
or an anchor/batch sender — same workflow, identifiable today;
introductory outreach sent 25 Dec 2026; a shadow-replay
follow-up was sent 28 Dec 2026 to 8 operators;
Palremit replied 'No' on 28 Dec 2026 at 16:01; pilot 0
(docs/MARKET-FIT.md beachhead section).
Buyer: payments/platform lead. Technical decision-maker: backend
lead. Daily operator: payout operations. Trigger: first timeout that
forces a "did we pay twice?" investigation. Barrier: integration
effort — answered by shadow replay first (target ±1 minute on the
operator's own CSV, unmeasured with a real operator), then SDK
wiring over the existing
signer workflow (PAYMENT-OBLIGATION-STANDARD.md). Payroll and
remittance are secondary expansion markets with starters already
runnable (`examples/starters/`).

**Self-service evaluation (no production data, no operator needed):**
`npm ci && node scripts/demo-marketplace-1000.mjs` (1,000 simulated
seller payouts through the cross-channel guard), `node -e "import('./src/obligation.mjs').then(m=>console.log(JSON.stringify(m.runNecessityExperiment(),null,2)))"`,
`npm run demo:channels`, `node scripts/proof.mjs`. Sample assurance passport
comes from the demo; security boundary in ../SECURITY.md; pilot
success criteria in PILOT-KIT.md. Self-evaluation is not
customer validation: pilot 0, independent reviewer 0, feedback 0,
willingness-to-pay unmeasured.

**Roadmap.** Phase 1 developer adoption: SDK, quick start, reference
integration, local evaluation (this release). Phase 2 application
integration: marketplace adapter, SDP reference workflow,
cross-channel interoperability, evidence passport (this release,
reference-grade). Phase 3 ecosystem adoption: stable versioned
contracts, compatibility documentation, community feedback process,
backward compatibility — future work, not claimed as done. No grants,
partnerships, or endorsements are claimed.

**Reading path 7/7 — end of the reading path** · Previous: [6. Pilot kit](PILOT-KIT.md) · Full path: [INDEX.md](INDEX.md). Everything beyond this point is reference or archive, not required reading.
