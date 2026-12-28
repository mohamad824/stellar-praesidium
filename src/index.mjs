// Stellar Praesidium — core public API only (Protect / Recover / Verify).
// One tenant + payout obligation, at most one execution claim across
// channels presenting the same stable reference through the gate
// against the same shared store (not network-wide exactly-once;
// manual/out-of-gate payments, a new reference, or separate stores
// are outside the boundary); UNKNOWN is unproven, not FAILED;
// outcomes investigated from ledger evidence, never blindly resent;
// settlement verified from Stellar records. Non-custodial: no keys,
// never signs, never submits. Everything else in src/ is internal
// tooling or archived evidence, not public API.
export { TAGLINE, POSITIONING, STAGES, preflight, gatePlan, recover, receipt, closedLoop } from './praesidium.mjs';
export { KNOWN_NETWORK_PASSPHRASES, addressKind, validateDestination, validateIssuer, validateAsset, validateAssetLabel, validateNetworkPassphrase, validatePaymentInput } from './validate.mjs';
// PROTECT: cross-channel obligation identity + atomic execution claim.
export { INTENT_DECISIONS, INTENT_STATES, RECOVERY_OUTCOMES,
  canonicalPaymentIntent, normalizeMemo, MEMO_TYPES,
  intentConflictFields, decideIntent,
  assessRecovery, transitionIntent, sealDecisionReceipt,
  verifyDecisionReceipt, verifyDecisionChain, MemoryIntentStore,
  CrossChannelIntentGuard, amountStroops }
  from './cross-channel-intent.mjs';
export { FileIntentStore } from './file-intent-store.mjs';
export { DuplicateGuard, MemoryGuardStore, FileGuardStore, guardPlan, reservePlan, reservePlanAsync, releasePlanReservations, validateBinding } from './engines/guard.mjs';
export { verifyBeforeSigning, verifyBeforeSigningAsync } from './engines/planner.mjs';
export { inspectUnsignedXdr, bindPlanXdr, issueSigningAuthorization, consumeSigningAuthorization, consumeSigningAuthorizationAsync, isLiveSigningAuthorization, verifySigningAuthorization, registerSigningAuthorization, registerSigningAuthorizationAsync, signingAuthorizationRecord, signingTxFingerprint, SIGNING_AUTHORIZATION_DOMAIN, DEFAULT_SIGNING_AUTHORIZATION_TTL_MS, MAX_SIGNING_AUTHORIZATION_TTL_MS } from './signing-gate.mjs';
// Obligation registry + unified persistence (memory / file / PostgreSQL).
export { OBLIGATION_SCHEMA, PASSPORT_FORMAT, EVENT_FORMAT,
  SETTLEMENT_ASSURANCE, AUTHENTICITY_UNVERIFIED,
  OBLIGATION_LIFECYCLE, RECOVERY_DECISIONS, SDK_ERROR_CODES,
  createObligation, validateObligation, amendObligation,
  recoveryDecision, createAssuranceEvent, AssuranceEventLog,
  exportEvidencePassport, verifyEvidencePassport,
  verifyEvidencePassportOnLedger, PraesidiumClient,
  mapSdpPaymentToObligation, createSdpReferenceAdapter }
  from './obligation.mjs';
export { MemoryObligationStore, FileObligationStore,
  PostgresObligationStore, POSTGRES_OBLIGATION_SCHEMA_SQL }
  from './obligation-store.mjs';
// RECOVER: UNKNOWN handling, fail-closed, no blind retry.
export { RecoveryMachine, RECOVERY_MACHINE_STATES } from './recovery-machine.mjs';
export { SUBMISSION_STATES, TERMINAL_STATES, classifySubmission, SubmissionTracker } from './engines/submission-state.mjs';
// VERIFY: ledger settlement evidence + tamper-evident receipts.
export { HORIZON, NETWORK, fetchTx, fetchAccount } from './horizon.mjs';
export { validateLedgerEvidence, settlementEvidenceDigest, evidenceIdentity, networkFromPassphrase, SETTLEMENT_NETWORKS } from './engines/settlement-evidence.mjs';
export { verifySettlement, fetchSettlementProof, fetchLedgerEvidence, settleWithLedgerProof } from './engines/settlement.mjs';
export { fetchHorizonSettlement, settleReservationFromLedger, explorerTxUrl, HORIZON_URLS } from './ledger-settlement.mjs';
export { fetchDualLedgerEvidence, settleWithDualLedgerProof, validateDualSources, DUAL_HORIZON_LABELS, LIVE_HORIZON_SOURCES } from './dual-horizon.mjs';
export { fetchLedgerEvidenceWithFallback, createEvidenceCache, STALE_CACHE_LABEL } from './horizon-fallback.mjs';
export { RECEIPT_STATUSES, canonicalReceiptBytes, receiptDigest, sealReceipt, verifyReceipt, ReceiptReplayRegistry } from './evidence-receipt.mjs';
export { signReceipt, verifySignedReceipt } from './signed-receipt.mjs';
export { appendEntry, verifyChain, exportChain, importAndVerifyChain, canonicalJson, GENESIS_HASH } from './chain.mjs';
export { verifyEvidence, buildEvidenceBundle, VERIFIER_STATUSES } from './verifier.mjs';
// Safety scope: deployment mode + store capability branding.
export { DEPLOYMENT_MODES, resolveDeploymentMode, permissiveWarnings, assertProductionDeployment, parseEnvBoolean, isProductionEnv } from './deployment-mode.mjs';
export { capabilityOf, isBrandedPersistent, isBrandedAsync, isPostgresShared, CAPABILITY_SCOPES } from './capability.mjs';
// Batch assurance inside the pillars: PROTECT gate, RECOVER timeline
// + exception queue, VERIFY reconciliation + audit export.
export { BATCH_ENTRY_RESULTS, TIMELINE_STATUSES,
  RECONCILIATION_STATUSES, EXCEPTION_DECISIONS, EXCEPTION_STATUSES,
  validateBatchSafety,
  buildEvidenceTimeline, reconcileBatch, ExceptionQueue,
  PostgresExceptionQueue, POSTGRES_EXCEPTION_QUEUE_SCHEMA_SQL,
  auditCsv, exportAuditEvidence, verifyAuditEvidence }
  from './batch-assurance.mjs';
// Adoption without integration: local-only shadow replay of an
// operator's own historical attempts through the real guard.
// Operator-supplied data; not a pilot, pilot stays 0.
export { SHADOW_REPLAY_LABEL, parseShadowReplayCsv, runShadowReplay,
  shadowReplayReportHash, verifyShadowReplayReport,
  formatShadowReplayMarkdown } from './shadow-replay.mjs';
