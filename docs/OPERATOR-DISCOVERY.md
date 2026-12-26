# Operator Discovery — questions, not assumed answers

<!-- docs-consistency: v1
status: current
commit: 5237588
timestamp: 2026-12-27T00:00:00Z
reproduction: read this file; interview an operator
result: discovery package; zero interviews completed, pilot 0
validation: operator-run
-->

Target: marketplace payout operators on Stellar paying many sellers.
Secondary (later): payroll, remittance, batch disbursement.
Completed interviews: **0**. Nothing below is evidence yet.

Pain areas to probe: duplicate handling, timeout/UNKNOWN handling,
manual reconciliation cost, audit/evidence needs, integration
barriers, security requirements, adoption objections.

Non-leading questions:
1. Walk me through your last payout batch, start to finish.
2. What happens when a submission response times out?
3. How do you know whether a seller was already paid?
4. Tell me about the last duplicate or near-duplicate.
5. How long does reconciling one uncertain payout take, and who does it?
6. What evidence do sellers/auditors ask for after a dispute?
7. Which tools (SDK, Horizon, SDP, wallet) are in your flow today?
8. Where does a retry enter through a second channel or batch?
9. What would block you from adding a pre-signing check?
10. What security review would a new component need?
11. How do you price the cost of one duplicate payout?
12. What would make you stop using such a tool?
