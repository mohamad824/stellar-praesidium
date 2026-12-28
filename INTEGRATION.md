# Integration — where Praesidium sits in the Stellar ecosystem

<!-- docs-consistency: v1
status: current
commit: cba5604
timestamp: 2026-12-28T15:25:00+07:00
reproduction: npm run demo:60
result: synchronized to anchor cba5604; JS 806 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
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

## Where Praesidium stops

- No custody, no keys, no signing, no submission — the operator's
  signer (SDP/wallet) always executes.
- Payment-operation verification only; path payments and
  create-account are not claimed as universally verified.
- Shared PostgreSQL across hosts is not proof of production HA.
- Pilot operators: 0. Independent reviewers: 0. Security audits: 0.
  Willingness-to-pay: not measured.
