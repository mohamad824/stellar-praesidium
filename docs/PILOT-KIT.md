# Pilot kit — Stellar Praesidium (self-serve)

<!-- docs-consistency: v1
status: current
commit: f0c15af
timestamp: 2026-12-28T20:15:00+07:00
reproduction: npm ci; node scripts/pilot.mjs -- --operator <name> --network testnet --sender G... --destination G... --amount 25 --asset XLM --memo pay-1 --key <stable-idempotency-key>
result: customer pilot count 0 (28 Dec 2026); JS 824 pass / 0 fail / 35 skipped at anchor f0c15af; onboarding checklist, operator-reported integration-time measurement and structured feedback added; no pilot, feedback, or integration-time data exists yet
validation: operator-run
-->

**Customer pilot count: 0 (28 Dec 2026).** No operator has run
Praesidium on a real payout yet, no operator feedback has been
received, and no integration time has been measured. This kit lets the
first operator onboard without the author, time their own integration,
and return structured feedback. Nothing in this kit fabricates a
pilot: a dry run is not a pilot, and a feedback form is not a pilot.

## Onboarding (operator, self-serve)

Prerequisites: Node >= 22.13.0 (see `engines` in `package.json`), your
own Stellar sender/destination accounts, and your own signer/wallet/PSP.
Praesidium is non-custodial: it never holds keys, never signs, never
submits. Signing and submission stay with the signer you already trust.

1. **Install.** Clone, `npm ci`. Time it (stage: `install`).
2. **Dry run with your own values** (no network, nothing signed):

   ```
   node scripts/pilot.mjs -- --operator "Your Org" --network testnet \
     --sender G... --destination G... --amount 25 --asset XLM \
     --memo pay-1 --key <stable-idempotency-key>
   ```

   It reserves the payout in the Duplicate Guard, attempts the same
   payout again (must be refused), runs the failure simulator, and
   writes `pilot-result.md` + `pilot-result.json` (refuses to overwrite
   either without `--force`; `--out <path>` relocates both; exit 0 =
   controls PASS, 1 = FAIL, 2 = invalid input). Running it bare uses
   checksum-valid EXAMPLE addresses and flags them as defaults in the
   output — re-run with your own values before publishing anything.
   Time it (stage: `dry-run`).
3. **Wire the gate before your signer.** Validation/reservation run
   before your signer signs the unsigned handoff. Two decisions are
   yours and both are load-bearing:
   - a **persistent** duplicate-guard store (file/Postgres). The pilot
     script's in-memory store proves the control in one process only;
     duplicates would survive a restart if you ship that.
   - a **stable idempotency key** per payout from your own system,
     reused unchanged on every retry. Without it there is no hard
     duplicate protection, only similarity warnings.
   Time it (stage: `wiring`).
4. **First real payout.** One payout, gate first, then your signer,
   then record the ledger tx hash in `pilot-result.md`. Time it
   (stage: `first-payout`). Only this step, done by an operator on a
   real payout with the hash recorded, counts as a pilot.
5. **Publish pass or fail.** Problems found are the most valuable
   output. Publish the filled `pilot-result.md` (+ JSON) or open an
   issue on the project repository with the feedback section filled in.
   The project does not claim any operator is piloting Praesidium
   until an operator publishes a filled result with a real tx hash.

## Integration-time measurement

Integration time is **operator-reported and self-timed** — the script
measures only its own runtime and never invents stage minutes.
Unreported stages stay `null` in `pilot-result.json`; the reported
total sums reported stages only and says so.

| Stage | Start | Stop | Flag |
|---|---|---|---|
| install | clone begins | `npm ci` exits 0 | `--minutes-install N` |
| dry-run | first pilot command | PASS with your own values | `--minutes-dry-run N` |
| wiring | first line of gate code | gate runs before your signer with a persistent store | `--minutes-wiring N` |
| first-payout | gate call for payout #1 | ledger tx hash recorded | `--minutes-first-payout N` |

`--started-at <ISO 8601>` additionally records wall-clock from when you
started to the dry-run result. Report interruptions honestly (note them
in the feedback section) rather than silently excluding them: with
pilot count 0 there is no baseline, and the first honest number —
however large — is worth more than a flattering one. No integration
time is claimed by the project until an operator publishes one.

## Feedback

The generated `pilot-result.md` carries the structured feedback
section: stage reached, where you got stuck (exact step + error text),
severity (blocker/major/minor/none), documentation gap, signer used,
production guard-store choice, whether you would run a real payout
through it and why, and consent to publish under your operator name.
Feedback from a dry run is welcome and valuable; it is labelled
feedback, never upgraded to a pilot.

Outreach note: this kit is published for whoever finds it. No operator
has been recruited, onboarded, or measured yet.

## Evaluation plan — how pilot 0 becomes evidence (merged 28 Dec 2026)

Pilot 0, independent reviewer 0. This plan defines, in advance, what
counts as a pilot and what its results would mean — so a future
pilot cannot be retro-labelled a success. Outreach status lives in
this pilot package (shadow-mode section); self-service instruments
(`node scripts/pilot.mjs`, `node scripts/self-service-pilot.mjs`) are not pilots.

### What counts as a pilot

A real external operator (not the author, not a fixture) runs
Praesidium against their own payout flow — testnet first — with
their own signer, and publishes or permits publication of the
measured results below, pass or fail. Anything less (demo, scan,
self-service hash check, operator-run testnet batch) keeps the
pilot count at 0.

### Entry criteria

- Operator pays third parties on Stellar (marketplace, payroll,
  remittance, or batch disbursement) or is integrating SDP.
- One named technical contact; 2-hour integration budget agreed.
- Testnet first; no mainnet value, no keys shared with Praesidium
  (it never holds keys, signs, or submits).
- Publication rule agreed up front: results published with the
  operator's name or anonymised segment, including failures.

### Measurements (the pilot's actual output)

| Measurement | How | Why it matters |
|---|---|---|
| Integration time | Wall-clock from clone to first gated payout | Falsifies/confirms the ≤2-hour wiring target (hypothesis, unmeasured; shadow replay target ±1 minute, also unmeasured) |
| Payouts gated | Count through PROTECT | Denominator for every rate |
| Duplicates blocked | PROTECT refusals on real retries | Direct loss avoided |
| UNKNOWNs resolved | RECOVER outcomes by hash, time to resolution | Support cost avoided |
| WILL_FAIL caught pre-signing | PROTECT validity verdicts vs on-chain outcome | Batch failure avoided |
| False blocks | Legitimate payouts refused, operator-adjudicated | The cost side; >1% fails the pilot |
| Incident cost baseline | Operator's own support/reconciliation minutes per incident | Replaces MARKET-FIT assumptions with measured C |
| Willingness-to-pay | Direct price-hypothesis question after results | Demand evidence, stated as stated-preference |

### Success / failure thresholds (set in advance)

- **Success:** integration ≤2 hours, zero duplicate settlements through the gate (same stable reference, same shared store),
  zero blind retries, false-block rate ≤1%, operator states the
  measured avoided cost exceeds the price hypothesis.
- **Failure:** integration >1 day, any duplicate settlement through
  the gate, false blocks >1%, or operator would not pay at any
  tested price. A failure result is published the same way.
- **Inconclusive:** too few payouts/incidents to measure rates —
  reported as inconclusive, pilot count still increments only if
  the operator actually ran it; rates stay unclaimed.

### Acceptance criteria — operational detail (agreed before the run)

The thresholds above only become evidence under these rules, fixed
in writing before the first gated payout. Pilot count is still 0;
nothing here describes a pilot that has happened.

**Minimum sample.** A success/failure verdict requires **all** of:
≥300 legitimate payouts presented through the gate, ≥20 retry /
duplicate presentations (real retries, or testnet-injected retries
labelled as injected and reported separately), and ≥5 UNKNOWN /
timeout cases (natural, or testnet-injected and labelled as such),
over ≥10 business days of operation. Below any minimum the result
is **inconclusive** by definition: counts are published, rates are
not claimed, and the pilot does not retroactively become a success
by lowering the bar. Every published rate carries its numerator,
denominator, and a 95% Wilson score interval — with 300 payouts,
3 false blocks is 1.0% with an interval that still includes rates
well above 1%, and the write-up must say so.

**False-block rate — denominator and adjudication.**
`false-block rate = adjudicated false blocks / adjudicated
legitimate first presentations`. The denominator is every
legitimate payout presented through the gate for the first time
that reached a decision; correctly blocked duplicates, changed-
terms CONFLICTs, and payouts refused for the operator's own input
errors (bad destination, insufficient funds, missing trustline)
are excluded from both numerator and denominator and counted
separately. A false block is a legitimate first presentation
refused (`DUPLICATE`/`CONFLICT`/`HOLD` attributable to Praesidium)
that should have been allowed. Each disputed case is adjudicated
independently by two named people — the operator's payout-
operations lead and the Praesidium maintainer — from the decision
receipt and the operator's payout record, within 5 business days;
**disagreement counts as a false block** (conservative rule), and
every adjudication (case id, both verdicts, final) is listed in
the published results. Duplicate settlements through the gate are
counted the same way: numerator over the same denominator, zero
tolerance per the thresholds above.

**Publication consent (template — sign before the run, not after).**

> Publication consent — Stellar Praesidium pilot
> Operator (legal name): ______  Segment (if anonymised): ______
> Named technical contact: ______  Date: ______
> We agree that the pilot results — integration time, payouts
> gated, duplicates blocked, UNKNOWNs and resolution times,
> false blocks with adjudications, incident-cost baseline,
> willingness-to-pay answer, and failures including a failure
> verdict — may be published by the Praesidium project
> [ ] under our operator name  [ ] anonymised by segment only.
> Testnet transaction hashes from the pilot may be published;
> mainnet hashes, account balances, beneficiary identities and
> commercially sensitive volumes may not. We get 5 business days
> to review the write-up for factual errors and confidential
> information; corrections of fact are incorporated, the verdict
> and measurements are not subject to approval. Either party may
> withdraw this consent in writing before first publication;
> after publication, withdrawal stops future use but cannot
> retract copies already published. No payment or consideration
> was exchanged for this pilot or for a favourable result.
> Signed (operator): ______  Signed (project): ______

**CSV data — retention and privacy (shadow replay and pilot data).**
Shadow-replay CSVs are processed locally (browser tab or the
operator's own machine) and are never uploaded to the project.
For any CSV or export the operator does share for analysis:
columns are limited to the documented schema
(`obligation_id,payer,beneficiary,amount,channel,asset,outcome`);
no secret keys (refused by the tooling), no beneficiary names,
emails, or other personal data — pseudonymise obligation ids and
beneficiaries before sharing. Shared raw files are held only by
the named contacts below, used only for the pilot measurements,
and **deleted within 30 days after the results write-up or on the
operator's written request, whichever is sooner**; only aggregates,
hashes, and the published write-up are retained. Suspected
unauthorised access to shared pilot data is notified to the other
party within 72 hours of discovery. The operator's own payout
records remain the operator's; nothing in the pilot transfers
ownership of operator data.

**Rollback and exit.** The operator may stop the pilot at any
time, for any reason, without penalty or fee: stop presenting new
attempts through the gate and revert to the pre-pilot signer path
(the gate sits beside the signer, so removal is a configuration
change on the operator's side, target ≤1 business day). In-flight
UNKNOWN obligations are listed and resolved from ledger evidence
or manually by the operator before exit completes — never blindly
resent to "clear the queue". On exit the project exports the
operator's obligations, decision receipts and assurance records
(JSON/CSV) to the operator, keeps the store read-only for 90 days
for dispute resolution, then deletes or returns it as the operator
directs. Stop rules above (duplicate settlement, key-sharing
request, mainnet-value pressure) trigger this same exit
immediately.

**Contacts and response times (fill in before the run; the pilot
does not start with blanks).**

| Role | Name | Contact | Covers |
|---|---|---|---|
| Operator technical contact | ______ | ______ | integration, adjudication |
| Operator payout-operations lead | ______ | ______ | false-block adjudication |
| Project maintainer | ______ | ______ (repo issue tracker for non-sensitive items) | gate behaviour, write-up |

Blockers (gate refusing legitimate payouts, UNKNOWN not resolving)
are acknowledged within 1 business day; suspected security issues
the same business day, by the fastest channel in the table, not
only a public issue. Routine questions: 3 business days.

### Timeline and safety

Week 0: recruitment + entry criteria. Week 1: testnet integration
and gated batch. Week 2: measured run + results write-up.
Stop rules: any duplicate settlement through the gate, any request to share keys,
or any mainnet-value pressure stops the pilot immediately.
Security boundary: ../SECURITY.md; the pilot
runs one arbiter (one PostgreSQL primary or one host file store).

## Shadow-mode package — follow-up sent 28 Dec 2026

**Status: sent, no pilot.** Introductory outreach sent 25 Dec 2026;
a shadow-replay follow-up was sent 28 Dec 2026 to 8 operators;
Palremit replied 'No' on 28 Dec 2026 at 16:01; pilot 0,
interviews 0. Nothing here claims a pilot exists.

### The ask (one paragraph, sendable as-is)

We built Stellar Praesidium, a non-custodial payment-intent layer
that grants at most one execution permission per tenant + obligation
(stable business reference) when retries arrive through different
channels via the gate against the same shared store, and holds
uncertain outcomes instead of blind-retrying. It is not a
network-wide exactly-once guarantee: manual/out-of-gate payments, a
new reference, or separate stores are outside that boundary, and
UNKNOWN is unproven, not FAILED. We are looking for one batch disbursement
operator already on Stellar (SDP operator class) or an anchor/batch
sender — the reachable beachhead; marketplace payout operators are
the expansion segment. First step is **Shadow Replay, about one
minute**: paste or open your own payout-attempt CSV in the dashboard
and the production guard replays it locally in your browser tab —
no upload, no account, no integration, no funds, no keys. Running
it is not a pilot and nothing is published without your approval.
We publish the result either way, including "this does not solve a
problem we have."

### What the operator runs (shadow, testnet, synthetic)

1. `npm ci && node scripts/operator-need-comparison.mjs` — see the A-J comparison.
2. `node scripts/self-service-pilot.mjs -- --network testnet --csv <their
   synthetic hashes>` — read-only recovery report on their hashes.
3. Optional: work through the single ROI model in
   [MARKET-FIT.md](MARKET-FIT.md) with their own numbers — zero-benefit
   case first, blocked exposure never counted as savings. (There is
   deliberately no second ROI script on the judge path.)

### What we measure (agreed before, reported as-is)

- Duplicate attempts detected / false ALLOW / false DUPLICATE.
- UNKNOWN outcomes held and how evidence resolved them.
- Operator minutes per incident, before vs with the report.
- Integration effort in minutes; blockers verbatim.
- Would they run it on a real payout, and at what price (WTP) —
  "no" is a valid, publishable answer.

### Safety and honesty terms

Testnet and synthetic data only; Praesidium never holds keys, never
signs, never submits; operator data stays theirs; publication only
with written consent (template in this pilot package (interview section));
negative results published with the same prominence. Success
thresholds are fixed in this pilot package (evaluation section) before the run,
not fitted after it.

## Commercial pilot and self-service dataset (merged 28 Dec 2026)

Pilot count 0. Package: synthetic dataset (`node scripts/demo-marketplace-1000.mjs`),
sandbox demo, integration checklist in
[OPERATOR.md](OPERATOR.md), metrics in
this pilot package (metrics section), shadow package
this pilot package (shadow-mode section). Measure duplicate
attempts detected, false positives, UNKNOWN resolution time, manual
interventions, integration effort, operator satisfaction, and estimated
financial impact (assumption-labelled). Self-evaluation is not customer
validation.

### Shadow replay on your own dataset — core, local-only (28 Dec 2026)

Fastest path: the dashboard **Shadow replay** panel — paste or open the CSV and the production guard replays it in your browser tab only (no upload, no storage, sealed JSON/Markdown report downloadable). Same core API (`parseShadowReplayCsv` / `runShadowReplay` / `verifyShadowReplayReport`, typed in the public facade) via CLI: `node scripts/pilot-dataset.mjs -- --csv your-attempts.csv` replays the
operator's own payout-attempt rows (one row per execution attempt:
`obligation_id,payer,beneficiary,amount` required; `channel,asset,
outcome` optional; sample `docs/examples/pilot-dataset-sample.csv`)
twice: BEFORE (no protection — duplicates/conflicts execute) vs AFTER
(the real PraesidiumClient guard — one ALLOW, DUPLICATE/UNKNOWN-retry
blocked, CONFLICT held). Output is a hash-sealed JSON + Markdown report
(`verifyShadowReplayReport()` detects any edited number; row
authenticity stays AUTHENTICITY_UNVERIFIED). Labelled
OPERATOR-SUPPLIED DATA: running it is not a pilot, blocked exposure is
not realized savings, pilot count stays 0.

## Pilot metrics — SYNTHETIC until an external operator runs it (merged 28 Dec 2026)

Computed by `pilotMetrics()` in `src/internal/commercial.mjs`: duplicate attempts
detected, false-positive rate, mean UNKNOWN resolution minutes, manual
interventions. Financial impact uses `calculateRoi()` with operator
inputs labelled ASSUMPTION. Success criteria are agreed before the pilot;
no external pilot, feedback, or willingness-to-pay exists yet.

## Operator interview kit — zero interviews completed (merged 28 Dec 2026)

**Completed interviews: 0. Status: NOT VALIDATED.** No fictional
operators, testimonials, or adoption numbers may be entered here.

Respondent profile: runs recurring Stellar payouts to many recipients
(batch disbursement / anchor sender first — the reachable beachhead;
marketplace sellers are the expansion segment), can
describe their retry/reconciliation flow, consents to notes.
Selection: named role + payout volume band + channels used recorded;
exclude anyone paid to praise the product.

Pain areas to probe: duplicate handling, timeout/UNKNOWN
handling, manual reconciliation cost, audit/evidence needs,
integration barriers, security requirements, adoption objections.

Non-leading questions: 1) Walk me through your last payout batch.
2) What happens when a submission response times out? 3) How do you
know a seller was already paid? 4) Tell me about the last duplicate
or near-duplicate — what did it cost? 5) Where can a retry enter
through a second channel, batch, or manual resend? 6) How long does
reconciling one uncertain payout take, and who does it? 7) What do
you use today (SDK, Horizon/RPC, SDP, wallet, idempotency keys) and
where does each stop helping? 8) What evidence do sellers/auditors
ask for in a dispute? 9) What would block a pre-signing check in
your flow? 10) What security review would a new component need?
11) If this removed one duplicate a month, what would that be worth
— and what would you actually pay? 12) What would make you stop?

Recording template per interview: date · role/volume band (no name
without consent) · channels · duplicate/UNKNOWN incidents (count,
cost, source) · current controls · verbatim objections ·
willingness-to-try/pay (exact words) · publication consent Y/N.

**Reading path 6/7** · Previous: [5. Market fit](MARKET-FIT.md) · Next: [7. Operator](OPERATOR.md) · Full path: [INDEX.md](INDEX.md). Reference and archive documents are not required reading.
