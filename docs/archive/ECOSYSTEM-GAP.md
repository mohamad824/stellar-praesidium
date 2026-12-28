# Ecosystem Gap — who does what, and what Praesidium adds

> **ARCHIVED (28 Dec 2026) — historical evidence only.** Not an active
> product feature, not required judge reading. Current product:
> PROTECT → RECOVER → VERIFY (see ../INDEX.md).


<!-- docs-consistency: v1
status: historical
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node scripts/demo-ecosystem-90.mjs && node -e "import('./src/obligation.mjs').then(m=>console.log(JSON.stringify(m.runNecessityExperiment(),null,2)))"
result: responsibility boundaries documented against official component purposes; pilot 0, no independent reviewer, no partnership claimed
validation: operator-run
historical-reason: archived 28 Dec 2026 — historical evidence, not an active product surface or required reading
-->

A transaction-processing system and a business-obligation assurance
system solve related but different responsibilities. Praesidium
coordinates the latter across execution channels; it replaces none of
the former. Official purposes (accessed 27 Dec 2026):
[Stellar docs](https://developers.stellar.org/docs),
[Horizon](https://developers.stellar.org/docs/data/apis/horizon),
[RPC](https://developers.stellar.org/docs/data/apis/rpc),
[SDP](https://developers.stellar.org/docs/platforms/stellar-disbursement-platform),
[Soroban](https://developers.stellar.org/docs/build/smart-contracts).

| Component | Already solves | Remains application/operator work | Praesidium adds |
|---|---|---|---|
| Stellar SDK | Build/sign/submit transactions | Which business payment this tx represents | Obligation identity bound before signing |
| Horizon / RPC | Ledger truth, tx status | Interpreting uncertainty for a payout obligation | UNKNOWN recovery decisions from ledger evidence |
| SDP | Disbursement creation, channel accounts, retry, submission | Cross-channel obligation coordination around SDP | Reference adapter; SDP keeps executing |
| Wallets / signers / multisig | Key custody and authorization to sign | Whether this obligation may execute at all, once | ALLOW/DUPLICATE/CONFLICT gate before signing |
| Soroban | On-chain contract logic | Off-chain business workflow coordination | Assurance record; optional anchor, not a contract replacement |
| App idempotency / DB uniqueness / queue dedupe | Exact request replay within one system | Same obligation as a *new* request on another channel/instance | One claim per obligation across channels (see NECESSITY-EXPERIMENT.md) |

Not claimed: official partnership, native SDP integration, ecosystem
adoption, or endorsement. The SDP adapter is a reference integration
tested against an operator-run SDP 7.2.0 testnet deployment
(SDP-INTEGRATION.md), not a third-party tenant.
