# Scripts — who needs which command

<!-- docs-consistency: v1
status: current
commit: 84b303a
timestamp: 2026-12-26T11:23:00Z
reproduction: npm run demo:60 && npm test && node scripts/docs-consistency.mjs
result: JS 691 pass / 0 fail / 34 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->


Judges need exactly two: `npm run demo:60` (60-second offline demo) and
`npm run validate:full` (full validation). Everything else is engineering
tooling, grouped below; nothing here is required to evaluate the product.
A regression test asserts every `package.json` script appears in exactly
one group, so this map cannot silently drift.

## Judge — the only commands a judge needs

- `npm run demo:60` — `node scripts/judge-path.mjs`
- `npm run judge:path` — `node scripts/judge-path.mjs`
- `npm run validate:full` — `node scripts/docs-consistency.mjs && node scripts/validate.mjs`
- `npm run judge` — `node scripts/judge-60.mjs`
- `npm run demo` — `node bin/praesidium.mjs demo`
- `npm run why:praesidium` — `node scripts/why-praesidium.mjs`
- `npm run proof` — `node scripts/proof.mjs`
- `npm run demo:channels` — `node scripts/demo-three-channels.mjs`
- `npm run demo:operator-need` — `node scripts/operator-need-comparison.mjs`
- `npm run demo:ecosystem` — `node scripts/demo-ecosystem.mjs` (real SDK unsigned preparation, external signer boundary, nothing signed/submitted)
- `npm run demo:ecosystem-90` — `node scripts/demo-ecosystem-90.mjs` (SIMULATION: 1,000 obligations, three channels, evidence passport, before/after)
- `npm run experiment:necessity` — fair-baseline necessity experiment, four approaches A–D (SIMULATION, machine-readable JSON)
- `npm run demo:stellar-integration` — `node scripts/demo-stellar-integration.mjs` (SIMULATION + real SDK unsigned preparation; responsibility table SDK/signer/Horizon/SDP/Praesidium; passport verified)
- `npm run verify:passport` — `node scripts/verify-passport.mjs <passport.json>` (standalone passport verifier, no instance, no network)
- `npm run demo:marketplace-1000` — `node scripts/demo-marketplace-1000.mjs` (SIMULATION: 1,000 seller payouts through the real cross-channel guard; risk dashboard, exposure, recovery queue)
- `npm run demo:e2e-external` — `node scripts/demo-e2e-external.mjs` (REAL TESTNET: separate external operator process holds disposable keys, SDK-prepares/signs/submits; Praesidium holds no keys, never signs/submits; distinct consecutive valid sequences per channel, duplicates blocked before signing, unguarded control arm executes both alternatives, response-loss-after-submission held UNKNOWN (not a network-failure test), settlement proven from Horizon; evidence `docs/e2e-external-workflow-evidence.json`)
- `npm run demo:postgres:channels` — `node scripts/demo-postgres-cross-instance.mjs` (real PostgreSQL required; exits 2 NOT RUN without one, never a substituted simulation)

## Developer — build, test, typecheck, docs

- `npm run test` — `node --test`
- `npm run typecheck` — `tsc --noEmit -p tsconfig.json`
- `npm run docs:check` — `node scripts/docs-consistency.mjs`
- `npm run validate` — `node scripts/validate.mjs`
- `npm run reproduce:one` — `bash verify.sh`
- `npm run demo:judge` — `node demo/judge-demo.mjs`
- `npm run bench` — `node bin/praesidium.mjs benchmark`
- `npm run bench:check` — `node bin/praesidium.mjs benchmark --quick --check`
- `node demo/bench-v2.mjs` — benchmark evidence generator (optional, no npm alias)
- `npm run bench:cpu` — `node scripts/benchmark.mjs cpu`
- `npm run bench:network` — `node scripts/benchmark.mjs network`
- `npm run evidence:metrics` — `node scripts/evidence-metrics.mjs`
- `npm run evidence:manifest` — `node scripts/evidence-manifest.mjs --generate`
- `npm run evidence:verify` — `node scripts/evidence-manifest.mjs --verify`
- `npm run wtp:analyze` — `node scripts/wtp-analyze.mjs`
- `npm run report:e2e` — `node scripts/stellar-e2e-report.mjs --write`
- `node demo/distributed2-outcomes.mjs` — distributed outcomes sweep (optional, no npm alias)

## Security — fuzz, mutation, adversarial, parity

- `npm run verify:differential` — `node scripts/differential-verification.mjs`
- `npm run validate:independent` — `node scripts/independent-validation.mjs`
- `npm run verify:receipt-standalone` — `node scripts/verify-receipt-standalone.mjs`
- `npm run verify:registry` — `node scripts/verify-evidence-registry.mjs`
- `npm run ceremony:key` — `node scripts/key-rotation-ceremony.mjs`
- `npm run ceremony:verify` — `node scripts/key-rotation-ceremony.mjs --verify docs/key-ceremony-evidence-20261225.json`

## Operations — PostgreSQL, chaos, testnet, deployment

- `npm run chaos:multihost` — `node scripts/multihost-chaos.mjs`
- `npm run chaos:netns` — `node scripts/netns-multihost-chaos.mjs`
- `npm run reliability:distributed` — `node scripts/distributed-reliability.mjs`
- `npm run bench:postgres` — `node scripts/benchmark.mjs postgres`
- `npm run deploy:testnet` — `bash scripts/deploy-testnet.sh`
- `npm run verify:testnet-anchor` — `bash scripts/verify-testnet-anchor.sh`
- `npm run pilot` — `node scripts/pilot.mjs`
- `npm run pilot:self-service` — `node scripts/self-service-pilot.mjs`
- `npm run pilot:testnet` — `node scripts/testnet-pilot.mjs`
- `npm run verify:pilot` — `node scripts/verify-pilot-evidence.mjs`
- `npm run pilot:sim` — `node scripts/operator-pilot-sim.mjs`
- `npm run operator:100` — `node scripts/operator-100-testnet.mjs`
- `npm run operator` — `node scripts/operator-batch.mjs`
- `npm run dual:live` — `node scripts/dual-horizon-live.mjs`
- `npm run demo:e2e-testnet` — `node scripts/judge-testnet-e2e.mjs`
- `npm run sdp:smoke` — `node scripts/sdp-live-smoke.mjs`
- `npm run test:postgres:docker` — `node scripts/pg-docker.mjs`
- `npm run setup:guided` — `node scripts/guided-setup.mjs`
- `npm run x402:live` — `node scripts/x402-live-testnet.mjs --write`
