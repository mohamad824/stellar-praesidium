# Enterprise Value

<!-- docs-consistency: v1
status: current
commit: 689177b
timestamp: 2026-12-27
reproduction: node --test test/commercial.test.mjs
result: commercial hypotheses and ROI model, assumption-labelled; pilot 0, no customer, willingness-to-pay unmeasured
validation: operator-run
-->


Value: duplicate-loss prevention with an auditable reason per block,
UNKNOWN recovery queue prioritized by exposure (retry never automatic),
ledger-bound settlement evidence, tamper-evident receipts, JSON/CSV audit
exports (`auditReportJson`/`auditReportCsv`), PostgreSQL multi-instance
coordination, REST API and JS/TS SDK. Cryptographic integrity is not
legal or regulatory compliance certification; passport authenticity stays
AUTHENTICITY_UNVERIFIED without a pinned issuer signature. No production
HA, SLA, pilot, or customer is claimed.

## Enterprise controls that function (27 Dec 2026)

Functioning today (`ENTERPRISE_READINESS` in `src/internal/enterprise.mjs`):
REST tenant/API-key auth fail-closed; role-based access
viewer/operator/admin with separation of duties (operator investigates
UNKNOWN, only admin approves retry/policy/retention/access; unknown
role/action denied); signed operator policy/approvals with replay
registry; evidence retention policy whose unresolved/legal-hold floors
override any configured period (decisions only — Praesidium deletes
nothing itself); HMAC-signed webhooks with replay window
(`src/operator.mjs`); PostgreSQL multi-instance coordination; JSON/CSV
audit exports and evidence passport. Not claimed: SSO/SAML, SCIM,
compliance certification, production HA, SLA, customer, pilot, or
willingness-to-pay (pilot 0).
