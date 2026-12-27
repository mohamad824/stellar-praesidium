# Interoperability — cross-application assurance events

<!-- docs-consistency: v1
status: current
commit: e1f20ea
timestamp: 2026-12-27
reproduction: node --test test/obligation-sdk.test.mjs
result: versioned event envelope with replay and ordering guard tested; pilot 0, no independent reviewer
validation: operator-run
-->

Several applications, workers, and services can participate in one
payment workflow through a minimal versioned envelope
(`praesidium/assurance-event/v1`, `src/obligation.mjs`):
`type, obligationId, tenantId, applicationId, correlationId,
sequence, payload, origin, atMs, eventId` (hash of the envelope).

`AssuranceEventLog.accept()` rejects tampered envelopes, exact
replays, and out-of-order sequences per tenant/application/obligation.

Trust boundary, stated plainly: a valid-looking identifier never makes
an application trusted. The envelope carries provenance and integrity;
**origin authentication and authorization remain the caller's
boundary** (signed policy / authenticated approval already exist in
the core for that). No new messaging platform is introduced — events
ride existing API/queue mechanisms. Evidence references travel as
hashes and ledger refs, never secrets or raw business payloads.
