# Limitations
**Execution boundary:** at most one execution permission per tenant + obligation (stable business reference), and only for attempts presented through the gate against the same shared store. This is not a network-wide exactly-once guarantee: Praesidium cannot prevent a manual payment or any payment outside the gate, a payment under a new reference, or duplicate claims coordinated through separate stores. UNKNOWN means the outcome is unproven — not FAILED, and not safe to retry until ledger evidence resolves it.
Pilot 0; independent reviewer/audit 0; traction 0/0; not production-ready.
PostgreSQL evidence = one-host chaos 48/48 (CI 51877068480) + physical
two-runner-VM chaos PASS (51876357366; chassis/AZ anti-affinity not
guaranteed). Archived historical evidence (not an active product
surface): an automated failover controller with durable PostgreSQL
fencing authority was tested in that archived work; there is no
real multi-host orchestrator, disk-full/PITR/backup-restore proof,
and no production deployment. Async replication can lose acknowledged commits
(window = lag at kill); only synchronous_commit=remote_apply reservations
carry the lost=0 claim, at the price of write unavailability when the
standby is down/lagging.
Horizon trusted for ledger evidence. Signing scope (A/B/C): A. In-memory unsigned authorization is single-process only. B. File-backed signed authorization and the file burn registry are cross-process on one host/shared filesystem, not multi-host. C. PostgreSQL-backed signed authorization and the PostgreSQL burn registry are shared across hosts using the same PostgreSQL database; this is not proof of production HA.
Archived historical evidence (not an active product surface): a
Soroban anchor was deployed on testnet only (v1 + Evidence Registry
v2 + key-ceremony anchor, verified live 25 Dec 2026); no mainnet
deployment, and anchoring is not a current feature. An anchor proves
commitment, not evidence correctness.
Certificate digest = integrity, not a signature or proof of payment alone.
