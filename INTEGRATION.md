# Integration — where Praesidium sits in the Stellar ecosystem

<!-- docs-consistency: v1
status: current
commit: 1f938d2
timestamp: 2026-12-28T20:15:00+07:00
reproduction: npm run demo:60
result: synchronized to anchor 1f938d2; JS 822 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
validation: operator-run
-->

**In plain language:** Praesidium sits next to the tools an operator
already uses. It checks and claims each payout; the existing wallet
or SDP still signs and sends it.

Praesidium is an operational assurance and evidence layer **around**
payment execution. It does not replace Stellar, Horizon/RPC, wallets,
signers, or the Stellar Disbursement Platform (SDP). It holds no keys,
never signs, and never submits.

## Ecosystem diagram

```text
Marketplace payout operator
        │  payout intent (unique reference)
        ▼
┌──────────────────────────────┐
│ Stellar Praesidium           │
│  PROTECT  validate, reserve, │
│           block duplicates   │
│  RECOVER  reconcile UNKNOWN, │
│           refuse blind retry │
│  VERIFY   ledger evidence,   │
│           hash-chained       │
│           receipt            │
└──────┬───────────────┬───────┘
       │ unsigned XDR  │ read-only evidence queries
       ▼               ▼
Operator signer    Horizon / RPC ──► Stellar ledger
(SDP / wallet)          ▲
       │ signed tx      │
       └────────────────┘
```

## Who provides what

| Capability | Stellar / Horizon | SDP / wallet | Praesidium |
|---|---|---|---|
| Settlement & finality | Yes | — | No — verifies it |
| Disbursement workflow | — | Yes | No — guards it |
| Signing & submission | — | Yes (operator) | Never |
| Duplicate-execution prevention across retries | No | Inside its own workflow only — credited: SDP `external_payment_id` + payment status (incl. PENDING) dedupe/track inside one SDP tenant (adapter maps both, `docs/SDP-INTEGRATION.md`, SDP 7.2.0 tested 25 Dec 2026); no cross-channel business-obligation claim outside that record | Yes — cross-channel intent claim + signing gate |
| UNKNOWN outcome recovery without blind resend | Raw data only | Workflow status only; no evidence-based retry policy across channels | Yes — reconcile-first decision |
| Verifiable settlement receipt for sellers/auditors | Raw data only | No | Yes — hash-chained decision receipts + evidence passport; anchored only where an external chain head is pinned |

## Verified integration evidence (operator-run, testnet)

- SDP 7.2.0 local deployment: disbursement testnet SUCCESS, Praesidium
  smoke ledger-verified 1/1. Not a third-party tenant, not mainnet.
- Archived historical evidence (not active product surfaces):
  x402 via OpenZeppelin Channels facilitator settled 0.1 USDC on
  testnet with replay rejected (26 Dec 2026 record; dependency and
  scripts since removed). MPP was mapping-only — never claimed live.
- Archived historical evidence: Soroban receipt anchor on testnet
  proved a digest existed at a ledger, not that a verdict was
  correct; anchoring is not an active feature.

## Real integration code (PostgreSQL, strict mode)

Install pinned to the reviewed commit (the package is not on npm
yet), plus the `pg` driver the operator owns — `pg` is not a
Praesidium runtime dependency:

```bash
npm install git+https://github.com/mohamad824/stellar-praesidium.git#1f938d20ff73c1b83c3b55f9543155168990128e
npm install pg@^8.23.1
```

```bash
# Strict deployment mode (opt-in; the unconfigured default is the
# permissive single-operator mode, warned on every evaluation).
# Production/multi-operator deployments must set these explicitly:
export PRAESIDIUM_PRODUCTION=1
export PRAESIDIUM_DEPLOYMENT_MODE=strict
# Equivalent alternative: PRAESIDIUM_STRICT_DEFAULT=1 makes strict
# the default when no mode is named. Add
# PRAESIDIUM_REQUIRE_EXPLICIT_DEPLOYMENT_MODE=1 to fail closed when
# no mode is configured at all. Boolean env values accept only
# 1/true/0/false; anything else is malformed and fails closed.
export DATABASE_URL=postgres://praesidium:***@db.internal:5432/praesidium
```

```js
// postgres-integration.mjs — production-shaped wiring.
// `pg` is NOT a Praesidium runtime dependency: the operator installs
// and owns the driver, pool sizing, credentials and TLS.
import pg from 'pg';
import { PraesidiumClient, PostgresObligationStore,
  assertProductionDeployment } from 'stellar-praesidium';

// Fail closed at startup: with PRAESIDIUM_PRODUCTION=1 and
// PRAESIDIUM_DEPLOYMENT_MODE=strict (see env block below) this
// throws unless strict/multi-operator mode is really configured.
assertProductionDeployment();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, // operator-supplied
  max: 10,
});
try {
  const store = new PostgresObligationStore(pool);
  await store.init(); // idempotent schema creation (advisory-locked)
  // PraesidiumClient.create() also calls store.init() before use,
  // so the explicit init above is belt-and-braces, not required.
  const client = await PraesidiumClient.create({ store });

  const made = await client.createObligation({
    tenantId: 'my-marketplace', applicationId: 'payouts',
    businessReference: 'seller-1048-june', // stable idempotency identity
    payer: process.env.PAYER_ACCOUNT,       // G... (your sender)
    beneficiary: process.env.BENEFICIARY_ACCOUNT, // G... (recipient)
    asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '',
  });
  if (!made.ok) throw new Error(`obligation refused: ${made.code}`);
  const obligation = made.obligation;

  const attempt = await client.authorizeAttempt(obligation.id,
    { channel: 'api' });
  if (attempt.decision !== 'ALLOW') {
    // DUPLICATE / CONFLICT / UNKNOWN / HOLD: do NOT sign. UNKNOWN is
    // unproven, not FAILED — resolve from ledger evidence first.
    throw new Error(`gate refused: ${attempt.decision}`);
  }
  // >>> SIGNER BOUNDARY: only now may YOUR wallet/SDP sign+submit.
  // >>> Praesidium holds no keys and never signs or submits.
  // After submission (or a lost response), record the outcome:
  //   await client.recordSubmission(obligation.id,
  //     { claimId: attempt.claimId, txHash, uncertain: true });
  // then verify settlement from Horizon evidence before any retry.
} finally {
  await pool.end();
}
```

Reading the flow: `createObligation` registers the stable business
reference once in the shared store; `authorizeAttempt` grants the
single execution claim (`ALLOW`) or refuses (`DUPLICATE` /
`CONFLICT` / `UNKNOWN` / `HOLD`) **before** your signer sees the
payout; a lost submission response is recorded `uncertain: true`
and held as UNKNOWN — unproven, not FAILED — until Horizon ledger
evidence resolves it; settlement is then verified from that
evidence and exported as a hash-sealed passport
(`client.exportPassport(id)` / `verifyEvidencePassport(...)`,
integrity verifiable offline, authenticity
`AUTHENTICITY_UNVERIFIED` unless an external anchor is pinned).
Retries from any channel re-present the same tenant + business
reference through the gate against the same database; a manual
payment, a new reference, or a separate store is outside the
boundary. Full golden path with every decision checked:
[examples/quickstart.mjs](examples/quickstart.mjs); operator
journey: [docs/OPERATOR.md](docs/OPERATOR.md).

## Where Praesidium stops

- No custody, no keys, no signing, no submission — the operator's
  signer (SDP/wallet) always executes.
- Payment-operation verification only; path payments and
  create-account are not claimed as universally verified.
- Shared PostgreSQL across hosts is not proof of production HA.
- Pilot operators: 0. Independent reviewers: 0. Security audits: 0.
  Willingness-to-pay: not measured.
