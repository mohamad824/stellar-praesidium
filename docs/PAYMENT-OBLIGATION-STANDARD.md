# Payment Obligation Standard

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node --test test/obligation-sdk.test.mjs && node scripts/demo-three-channels.mjs
result: canonical obligation identity, lifecycle, amendment and SDK facade tested; pilot 0, no independent reviewer
validation: operator-run
-->

One payment obligation. Multiple execution channels. One reliable
assurance record.

## Identity

An obligation is identified by **tenant + business reference**
(`seller-1048-june`), never by transaction hash, channel, or request
id — those change per retry. The canonical payload binds payer,
beneficiary, asset + issuer, exact amount in stroops, network, and
memo; channel and request id are excluded by construction, so the
same obligation arriving via API, worker retry, manual re-send, or a
second instance resolves to the same record. Different tenants never
collide. Amount + recipient similarity is *not* identity: recurring
payouts to the same seller are legitimate new obligations.

Schema `praesidium/payment-obligation/v1` (`src/obligation.mjs`):
`id, tenantId, applicationId, businessReference, payer, beneficiary,
asset, amountStroops, network, memo, expiresAtMs, policyVersion,
createdAtMs, version, amendments, status, payloadHash,
obligationHash, attemptRefs, settlementRefs`. The obligation hash
covers identity and terms; status and references mutate through the
lifecycle and are covered by decision receipts and the evidence
passport.

## Lifecycle

`CREATED → VALIDATED → AUTHORIZED → SUBMITTED → CONFIRMED / FAILED /
UNKNOWN` (plus `EXPIRED`, `CANCELLED`). UNKNOWN means the outcome
is unproven — not FAILED. It fails closed: retry is forbidden until
ledger evidence resolves it. **Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it. Recovery decisions are
explicit: `SAFE_TO_RETRY`, `DO_NOT_RETRY`, `WAIT_FOR_VERIFICATION`,
`REQUIRES_OPERATOR_REVIEW`. A timeout never proves failure; an HTTP
response never proves success; one "not found" proves nothing.

## Amendments

Material changes (payer, beneficiary, asset, amount, network, memo,
business reference) are rejected unless explicitly authorized with a
reason, and only before any execution claim. After a claim, the same
change is a `CONFLICT` at the guard — never a silent rewrite. Every
amendment is versioned with changed fields, reason, and previous hash.

## SDK (five minutes)

```js
import { PraesidiumClient } from 'stellar-praesidium';
const client = new PraesidiumClient();
const { obligation } = client.createObligation({ tenantId,
  businessReference, payer, beneficiary, asset, amount });
const auth = client.authorizeAttempt(obligation.id, { channel: 'api' });
if (auth.decision === 'ALLOW') { /* your existing signer signs */ }
client.recordSubmission(obligation.id,
  { claimId: auth.claimId, txHash, uncertain });
// Caller-asserted evidence: RECEIPT_BOUND, settlementProven false.
// Horizon is not consulted on this path.
client.verifySettlement(obligation.id, ledgerEvidence);
// Direct Horizon lookup + operation match: LEDGER_VERIFIED,
// settlementProven true only if the transition also commits.
await client.verifySettlementOnLedger(obligation.id, txHash);
const passport = client.exportPassport(obligation.id);
```

Stable error codes: `INVALID_OBLIGATION`, `OBLIGATION_NOT_FOUND`,
`OBLIGATION_CONFLICT`, `OBLIGATION_EXPIRED`,
`AMENDMENT_NOT_AUTHORIZED`, `INVALID_EVENT`, `EVENT_REPLAY`,
`PASSPORT_INVALID`. No secret or signing-key handling anywhere.
Starters: `examples/starters/` (marketplace, payroll, remittance —
one core). Coordination scope stays honest per store: memory = one
process, file = one host, PostgreSQL = shared database across
instances; none of that is proof of production HA.

## Persistence (unified ObligationStore)

One store owns the obligation registry, the execution claim and the
decision-receipt chain in a single atomic section — there is no
split where the guard is durable but the registry is process-local.

```js
import { PraesidiumClient, PostgresObligationStore }
  from 'stellar-praesidium';
const client = await PraesidiumClient.create({
  store: new PostgresObligationStore(pool) });
const { obligation } = await client.createObligation(input);
const authorization = await client.authorizeAttempt(obligation.id);
```

Scopes, honestly: `MemoryObligationStore` = one process;
`FileObligationStore` = one host (lockfile + atomic rename, restart
keeps UNKNOWN/SUBMITTED/CONFIRMED/FAILED); `PostgresObligationStore`
= shared database across instances (advisory locks, primary keys,
unique tenant+business reference, obligation+claim+receipt in one
transaction). Store failure fails closed (`HOLD` /
`STORE_UNAVAILABLE`) — never a silent memory fallback, never a
fabricated ALLOW. None of this is proof of production HA.
