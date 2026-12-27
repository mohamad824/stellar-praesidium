# Operator Interview Kit — zero interviews completed

<!-- docs-consistency: v1
status: current
commit: 6a694c7
timestamp: 2026-12-27
reproduction: read this file; interview a real operator
result: interview instrument; 0 completed, NOT VALIDATED; pilot 0, independent reviewer 0
validation: operator-run
-->

**Completed interviews: 0. Status: NOT VALIDATED.** No fictional
operators, testimonials, or adoption numbers may be entered here.

Respondent profile: runs recurring Stellar payouts to many recipients
(marketplace sellers first; payroll/remittance/batch second), can
describe their retry/reconciliation flow, consents to notes.
Selection: named role + payout volume band + channels used recorded;
exclude anyone paid to praise the product.

Pain areas to probe: duplicate handling, timeout/UNKNOWN
handling, manual reconciliation cost, audit/evidence needs,
integration barriers, security requirements, adoption objections.

Non-leading questions: 1) Walk me through your last payout batch.
2) What happens when a submission response times out? 3) How do you
know a seller was already paid? 4) Tell me about the last duplicate
or near-duplicate — what did it cost? 5) Where can a retry enter
through a second channel, batch, or manual resend? 6) How long does
reconciling one uncertain payout take, and who does it? 7) What do
you use today (SDK, Horizon/RPC, SDP, wallet, idempotency keys) and
where does each stop helping? 8) What evidence do sellers/auditors
ask for in a dispute? 9) What would block a pre-signing check in
your flow? 10) What security review would a new component need?
11) If this removed one duplicate a month, what would that be worth
— and what would you actually pay? 12) What would make you stop?

Recording template per interview: date · role/volume band (no name
without consent) · channels · duplicate/UNKNOWN incidents (count,
cost, source) · current controls · verbatim objections ·
willingness-to-try/pay (exact words) · publication consent Y/N.
