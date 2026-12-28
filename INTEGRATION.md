# Integration — where Praesidium sits in the Stellar ecosystem

<!-- docs-consistency: v1
status: current
commit: 49945b7
timestamp: 2026-12-28T13:10:00+07:00
reproduction: npm run demo:60
result: synchronized to anchor 49945b7; JS 746 pass / 0 fail / 35 skipped operator-run; pilot 0, no independent reviewer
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
│           signed receipt     │
└──────┬───────────────┬───────┘
       │ unsigned XDR  │ read-only evidence queries
       ▼               ▼
Operator signer    Horizon / RPC ──► Stellar ledger
(SDP / wallet)          ▲
       │ signed tx      │ Soroban receipt anchor (testnet)
       └────────────────┘
```

## Who provides what

| Capability | Stellar / Horizon | SDP / wallet | Praesidium |
|---|---|---|---|
| Settlement & finality | Yes | — | No — verifies it |
| Disbursement workflow | — | Yes | No — guards it |
| Signing & submission | — | Yes (operator) | Never |
| Duplicate-execution prevention across retries | No | Partial | Yes — intent reservation + signing gate |
| UNKNOWN outcome recovery without blind resend | Raw data only | Partial | Yes — reconcile-first decision |
| Verifiable settlement receipt for sellers/auditors | Raw data only | No | Yes — signed, hash-chained, anchored |

## Verified integration evidence (operator-run, testnet)

- SDP 7.2.0 local deployment: disbursement testnet SUCCESS, Praesidium
  smoke ledger-verified 1/1. Not a third-party tenant, not mainnet.
- x402 via OpenZeppelin Channels facilitator: settle 0.1 USDC on
  testnet, replay rejected. MPP is mapping-only — not claimed live.
- Soroban receipt anchor on testnet: proves a digest existed at a
  ledger, not that a verdict was correct.

## Where Praesidium stops

- No custody, no keys, no signing, no submission — the operator's
  signer (SDP/wallet) always executes.
- Payment-operation verification only; path payments and
  create-account are not claimed as universally verified.
- Shared PostgreSQL across hosts is not proof of production HA.
- Pilot operators: 0. Independent reviewers: 0. Security audits: 0.
  Willingness-to-pay: not measured.
