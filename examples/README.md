# Examples — integrate, shadow-replay, reproduce

Three entry points, in increasing effort. Status, stated plainly
(28 Dec 2026): **pilot operators 0, independent reviewers 0.** Outreach
for shadow replay was sent to 8 operators; Palremit replied 'No' on
28 Dec 2026 at 16:01 WIB, and no operator has run shadow replay or
a pilot yet.
Running anything below does not make you a pilot or a reviewer —
publishing your result (pass or fail) is what would change that.

## 1. Minimal integration (offline, ~1 minute)

The package is **not published on npm yet** — do not
`npm install stellar-praesidium` expecting this code. Install from
git (Node >= 22.13), pinned to commit `b108f3d` (move the pin only
after reviewing a newer commit):

```bash
npm install git+https://github.com/mohamad824/stellar-praesidium.git#b108f3d2e5d34e6c65527d3bb47d9897e609ba58
```

Then run [`quickstart.mjs`](quickstart.mjs) (28 lines of code;
in a clone: `npm ci && npm run example`). It registers one payout
obligation and checks every decision, exiting non-zero if any
differs:

```text
api            ALLOW        ← only now may YOUR signer sign+submit
worker retry   DUPLICATE    ← retry refused before a second signing
manual resend  DUPLICATE
amount 500     CONFLICT     ← same reference, changed amount: held
retry unknown  UNKNOWN      ← lost response held, never blindly resent
settlement     VERIFIED RECEIPT_BOUND
passport       integrity VERIFIED (authenticity AUTHENTICITY_UNVERIFIED)
PASS golden path: ALLOW → DUPLICATE → CONFLICT → UNKNOWN → VERIFIED
```

Praesidium holds no keys and never signs or submits; your existing
wallet/SDP stays the signer. The claim is at most one execution
permission per tenant + obligation (stable business reference)
through the gate against the same shared store — not a network-wide
exactly-once guarantee: manual/out-of-gate payments, a new
reference, or separate stores are outside that boundary, and
UNKNOWN is unproven, not FAILED. The example uses the single-process
memory store and simulated settlement evidence (labelled as such in
the code) — production passes a PostgreSQL store and verifies
against Horizon; see [`../INTEGRATION.md`](../INTEGRATION.md) and
[`../QUICKSTART.md`](../QUICKSTART.md). Always `await` client calls:
memory answers synchronously, PostgreSQL returns promises.

## 2. Shadow replay on your own attempts (~1 minute, local-only)

No integration, no account, no upload, no funds, no keys. Replay
your historical payout attempts through the real guard and see what
would have been blocked. First the shipped sample, from a clone:

```bash
npm ci
node scripts/pilot-dataset.mjs -- --csv docs/examples/pilot-dataset-sample.csv --out shadow-report --force
```

Expected: `rows=5 … before: 2 duplicate executions … after: 1 blocked,
1 conflicts, 1 UNKNOWN held`, plus `shadow-report.json` +
`shadow-report.md` (hash-sealed; `verifyShadowReplayReport()`
detects any edited number). Then your own data — one row per
execution attempt, in the order they happened:

```csv
obligation_id,channel,payer,beneficiary,amount,asset,outcome
seller-1048-june,api,G...,G...,250,XLM,unknown
seller-1048-june,worker-retry,G...,G...,250,XLM,
```

Required columns: `obligation_id,payer,beneficiary,amount`.
Optional: `channel,asset,outcome` (`settled|unknown|failed`).
Secret keys in the CSV are refused. The dashboard Shadow replay
panel does the same in your browser tab only. The report is labelled
OPERATOR-SUPPLIED DATA: blocked exposure is not realized savings,
row authenticity stays `AUTHENTICITY_UNVERIFIED`, and running it is
not a pilot (pilot stays 0). Full operator kit:
[`../docs/PILOT-KIT.md`](../docs/PILOT-KIT.md).

## 3. Reproduce as an outside party (one command)

```bash
git clone https://github.com/mohamad824/stellar-praesidium
cd stellar-praesidium && RIVF_SEED=<your-own-seed> ./verify.sh
```

Python 3 >= 3.9 standard library only; no install, no network, no
secret. The verifier is written separately from the main
implementation, so it cannot rubber-stamp it. Expected: `[PASS]`
summary lines and `RESULT: PASS`, exit 0, with fresh reports under
`independent-validation/reports/` (that diff in your clone is your
result). Publish pass **or** fail using the short template in
[`../independent-validation/RESULT-TEMPLATE.md`](../independent-validation/RESULT-TEMPLATE.md)
— seed, exact commit, unedited output. Until an outside party does
that, every committed report is author/operator-run, **not**
independent validation (reviewer 0). Deeper path and limits:
[`../independent-validation/README.md`](../independent-validation/README.md).
