# Scripts — who needs which command

<!-- docs-consistency: v1
status: current
commit: cba5604
timestamp: 2026-12-28T15:25:00+07:00
reproduction: npm run demo:60 && npm test && node scripts/docs-consistency.mjs
result: JS 806 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->


Judges need exactly two commands: `npm run demo:60` (60-second offline
demo) and `npm run validate` (full validation; needs a Rust toolchain
for the kernel step and overwrites `validation-report.json` — see
QUICKSTART §2). The judge group below lists those two required
commands plus four optional judge-adjacent ones (channels demo,
PostgreSQL channels demo, developer example, passport verifier) for
judges who want to go further; none of the four is required.
Everything else is engineering tooling, grouped below; nothing else
here is required to evaluate the product.
A regression test asserts every `package.json` script appears in exactly
one group, so this map cannot silently drift.

## Judge — two required commands, plus four optional

- `npm run demo:60` — `node scripts/judge-path.mjs` (the one judge demo: offline, 4/4 PASS or exit 1)
- `npm run validate` — `node scripts/validate.mjs` (full validation: demo, JS suite, Rust, evidence verifier)
- `npm run demo:channels` — `node scripts/demo-three-channels.mjs` (one obligation, three channels, one ALLOW)
- `npm run demo:postgres:channels` — `node scripts/demo-postgres-cross-instance.mjs` (real PostgreSQL required; exits 2 NOT RUN without one, never a substituted simulation)
- `npm run example` — `node examples/quickstart.mjs` (developer golden path: create → ALLOW → DUPLICATE → CONFLICT → UNKNOWN → passport, offline)
- `npm run verify:passport` — `node scripts/verify-passport.mjs <passport.json>` (standalone passport verifier, no instance, no network)

Internal tooling, no npm alias (not judge surface; kept because each
checks something the demo does not): `node scripts/judge-60.mjs`
(9-scenario path + Horizon probe / live-anchor check),
`node scripts/proof.mjs` (why-scenario + judge path aggregate),
`node scripts/judge-scorecard.mjs` (rubric dimensions mapped to
offline checks, no scores assigned), `node bin/praesidium.mjs demo`
(simulated walkthrough), `node scripts/why-praesidium.mjs`,
`node scripts/demo-stellar-integration.mjs`,
`node scripts/demo-e2e-external.mjs` (REAL TESTNET: separate external
operator process holds disposable keys, SDK-prepares/signs/submits;
Praesidium holds no keys, never signs/submits; duplicates blocked
before signing, unguarded control arm executes both alternatives,
response-loss-after-submission held UNKNOWN (not a network-failure
test), settlement proven from Horizon; evidence
`docs/e2e-external-workflow-evidence.json`), and the archived demos
`node scripts/operator-need-comparison.mjs`,
`node scripts/demo-ecosystem.mjs`,
`node scripts/demo-ecosystem-90.mjs`,
`node scripts/demo-marketplace-1000.mjs`.
Necessity experiment (SIMULATION, machine-readable JSON):
`node -e "import('./src/obligation.mjs').then(m=>console.log(JSON.stringify(m.runNecessityExperiment(),null,2)))"`.

## Developer — build, test, typecheck, docs

- `npm run test` — `node --test`
- `npm run typecheck` — `tsc --noEmit -p tsconfig.json`
- `npm run docs:check` — `node scripts/docs-consistency.mjs`
- internal, no npm alias — `bash verify.sh`
- `node demo/judge-demo.mjs` — optional, no npm alias
- archived benchmark — `node scripts/benchmark.mjs cpu`
- archived benchmark check — direct script only
- `node demo/bench-v2.mjs` — benchmark evidence generator (optional, no npm alias)
- `node scripts/benchmark.mjs cpu` — optional, no npm alias
- `node scripts/benchmark.mjs network` — optional, no npm alias
- `node scripts/evidence-metrics.mjs` — optional, no npm alias
- `node scripts/evidence-manifest.mjs --generate` — optional, no npm alias
- internal, no npm alias — `node scripts/evidence-manifest.mjs --verify`
- `node scripts/wtp-analyze.mjs` — optional, no npm alias
- `node scripts/stellar-e2e-report.mjs --write` — optional, no npm alias
- `node demo/distributed2-outcomes.mjs` — distributed outcomes sweep (optional, no npm alias)

## Security — fuzz, mutation, adversarial, parity

- internal, no npm alias — `node scripts/differential-verification.mjs`
- internal, no npm alias — `node scripts/independent-validation.mjs`
- `node scripts/verify-receipt-standalone.mjs` — optional, no npm alias
- internal, no npm alias — `node scripts/verify-evidence-registry.mjs`
- archived, no npm alias — `node scripts/key-rotation-ceremony.mjs`
- archived, no npm alias — `node scripts/key-rotation-ceremony.mjs --verify docs/key-ceremony-evidence-20261225.json`

## Operations — PostgreSQL, chaos, testnet, deployment

- archived, no npm alias — `node scripts/multihost-chaos.mjs`
- archived, no npm alias — `node scripts/netns-multihost-chaos.mjs`
- archived, no npm alias — `node scripts/distributed-reliability.mjs`
- `node scripts/benchmark.mjs postgres` — optional, no npm alias
- archived, no npm alias — `bash scripts/deploy-testnet.sh`
- archived, no npm alias — `bash scripts/verify-testnet-anchor.sh` (weekly workflow calls it directly)
- internal, no npm alias — `node scripts/pilot.mjs`
- internal, no npm alias — `node scripts/self-service-pilot.mjs`
- `node scripts/pilot-dataset.mjs` — shadow replay CLI over the core `src/shadow-replay.mjs` API (operator dataset before/after replay, hash-sealed report; dashboard panel runs the same code locally in the browser)
- archived, no npm alias — `node scripts/testnet-pilot.mjs`
- archived, no npm alias — `node scripts/verify-pilot-evidence.mjs`
- `node scripts/operator-pilot-sim.mjs` — optional, no npm alias
- archived, no npm alias — `node scripts/operator-100-testnet.mjs`
- internal, no npm alias — `node scripts/operator-batch.mjs`
- archived, no npm alias — `node scripts/dual-horizon-live.mjs`
- archived, no npm alias — `node scripts/judge-testnet-e2e.mjs`
- archived, no npm alias — `node scripts/sdp-live-smoke.mjs`
- internal, no npm alias — `node scripts/pg-docker.mjs`
- archived, no npm alias — `node scripts/guided-setup.mjs`
