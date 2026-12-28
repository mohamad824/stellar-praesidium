// TypeScript declarations for the Stellar Praesidium core public API
// (Protect / Recover / Verify only; src/index.mjs). Shapes are open
// records returned by the engines; see docs/INTERFACES.md.
type AnyRecord = { [key: string]: unknown };
export interface Payout {
  sender?: string; destination: string; asset: string; amount: string;
  memo?: string; idempotencyKey?: string | null;
  [key: string]: unknown;
}

export function addressKind(...args: any[]): any;
export function amendObligation(...args: any[]): any;
export function amountStroops(...args: any[]): any;
export function appendEntry(...args: any[]): any;
export function assertProductionDeployment(...args: any[]): any;
export function assessRecovery(...args: any[]): any;
export class AssuranceEventLog { constructor(...args: any[]); [key: string]: any; }
export const AUTHENTICITY_UNVERIFIED: string;
export function bindPlanXdr(...args: any[]): any;
export function buildEvidenceBundle(...args: any[]): any;
export function canonicalJson(...args: any[]): any;
export function canonicalPaymentIntent(...args: any[]): any;
export function normalizeMemo(...args: any[]): any;
export const MEMO_TYPES: readonly string[];
export function canonicalReceiptBytes(...args: any[]): any;
export const CAPABILITY_SCOPES: readonly string[];
export function capabilityOf(...args: any[]): any;
export function classifySubmission(...args: any[]): any;
export function closedLoop(...args: any[]): any;
export function consumeSigningAuthorization(...args: any[]): any;
export function consumeSigningAuthorizationAsync(...args: any[]): any;
export function createAssuranceEvent(...args: any[]): any;
export function createEvidenceCache(...args: any[]): any;
export function createObligation(...args: any[]): any;
export class CrossChannelIntentGuard { constructor(...args: any[]); [key: string]: any; }
export function decideIntent(...args: any[]): any;
export const DEFAULT_SIGNING_AUTHORIZATION_TTL_MS: number;
export const DEPLOYMENT_MODES: readonly string[];
export const DUAL_HORIZON_LABELS: AnyRecord;
export class DuplicateGuard { constructor(...args: any[]); [key: string]: any; }
export const EVENT_FORMAT: string;
export function evidenceIdentity(...args: any[]): any;
export function explorerTxUrl(...args: any[]): any;
export function exportChain(...args: any[]): any;
export function exportEvidencePassport(...args: any[]): any;
export function fetchAccount(...args: any[]): any;
export function fetchDualLedgerEvidence(...args: any[]): any;
export function fetchHorizonSettlement(...args: any[]): any;
export function fetchLedgerEvidence(...args: any[]): any;
export function fetchLedgerEvidenceWithFallback(...args: any[]): any;
export function fetchSettlementProof(...args: any[]): any;
export function fetchTx(...args: any[]): any;
export class FileGuardStore { constructor(...args: any[]); [key: string]: any; }
export class FileIntentStore { constructor(...args: any[]); [key: string]: any; }
export class FileObligationStore { constructor(...args: any[]); [key: string]: any; }
export function gatePlan(...args: any[]): any;
export const GENESIS_HASH: string;
export function guardPlan(...args: any[]): any;
export const HORIZON: string;
export const HORIZON_URLS: AnyRecord;
export function importAndVerifyChain(...args: any[]): any;
export function inspectUnsignedXdr(...args: any[]): any;
export const INTENT_DECISIONS: readonly string[];
export const INTENT_STATES: readonly string[];
export function intentConflictFields(...args: any[]): any;
export function isBrandedAsync(...args: any[]): any;
export function isBrandedPersistent(...args: any[]): any;
export function isLiveSigningAuthorization(...args: any[]): any;
export function isPostgresShared(...args: any[]): any;
export function isProductionEnv(...args: any[]): any;
export function issueSigningAuthorization(...args: any[]): any;
export const KNOWN_NETWORK_PASSPHRASES: AnyRecord;
export const LIVE_HORIZON_SOURCES: AnyRecord;
export const MAX_SIGNING_AUTHORIZATION_TTL_MS: number;
export class MemoryGuardStore { constructor(...args: any[]); [key: string]: any; }
export class MemoryIntentStore { constructor(...args: any[]); [key: string]: any; }
export class MemoryObligationStore { constructor(...args: any[]); [key: string]: any; }
export const NETWORK: string;
export function networkFromPassphrase(...args: any[]): any;
export const OBLIGATION_LIFECYCLE: readonly string[];
export const OBLIGATION_SCHEMA: string;
export function parseEnvBoolean(...args: any[]): any;
export const PASSPORT_FORMAT: string;
export function permissiveWarnings(...args: any[]): any;
export const POSITIONING: string;
export const POSTGRES_OBLIGATION_SCHEMA_SQL: string;
export class PostgresObligationStore { constructor(...args: any[]); [key: string]: any; }
export class PraesidiumClient { constructor(...args: any[]); [key: string]: any; }
export function preflight(...args: any[]): any;
export function receipt(...args: any[]): any;
export const RECEIPT_STATUSES: readonly string[];
export function receiptDigest(...args: any[]): any;
export class ReceiptReplayRegistry { constructor(...args: any[]); [key: string]: any; }
export function recover(...args: any[]): any;
export const RECOVERY_DECISIONS: readonly string[];
export const RECOVERY_MACHINE_STATES: readonly string[];
export const RECOVERY_OUTCOMES: readonly string[];
export function recoveryDecision(...args: any[]): any;
export class RecoveryMachine { constructor(...args: any[]); [key: string]: any; }
export function registerSigningAuthorization(...args: any[]): any;
export function registerSigningAuthorizationAsync(...args: any[]): any;
export function releasePlanReservations(...args: any[]): any;
export function reservePlan(...args: any[]): any;
export function reservePlanAsync(...args: any[]): any;
export function resolveDeploymentMode(...args: any[]): any;
export const SDK_ERROR_CODES: readonly string[];
export function sealDecisionReceipt(...args: any[]): any;
export function sealReceipt(...args: any[]): any;
export const SETTLEMENT_ASSURANCE: readonly string[];
export const SETTLEMENT_NETWORKS: readonly string[];
export function settlementEvidenceDigest(...args: any[]): any;
export function settleReservationFromLedger(...args: any[]): any;
export function settleWithDualLedgerProof(...args: any[]): any;
export function settleWithLedgerProof(...args: any[]): any;
export const SIGNING_AUTHORIZATION_DOMAIN: string;
export function signingAuthorizationRecord(...args: any[]): any;
export function signingTxFingerprint(...args: any[]): any;
export function signReceipt(...args: any[]): any;
export const STAGES: readonly string[];
export const STALE_CACHE_LABEL: string;
export const SUBMISSION_STATES: readonly string[];
export class SubmissionTracker { constructor(...args: any[]); [key: string]: any; }
export const TAGLINE: string;
export const TERMINAL_STATES: readonly string[];
export function transitionIntent(...args: any[]): any;
export function validateAsset(...args: any[]): any;
export function validateAssetLabel(...args: any[]): any;
export function validateBinding(...args: any[]): any;
export function validateDestination(destination: string): { ok: boolean; errors: string[]; [key: string]: unknown };
export function validateDualSources(...args: any[]): any;
export function validateIssuer(...args: any[]): any;
export function validateLedgerEvidence(...args: any[]): any;
export function validateNetworkPassphrase(...args: any[]): any;
export function validateObligation(...args: any[]): any;
export function validatePaymentInput(...args: any[]): any;
export const VERIFIER_STATUSES: readonly string[];
export function verifyBeforeSigning(...args: any[]): any;
export function verifyBeforeSigningAsync(...args: any[]): any;
export function verifyChain(...args: any[]): any;
export function verifyDecisionChain(...args: any[]): any;
export function verifyDecisionReceipt(...args: any[]): any;
export function verifyEvidence(...args: any[]): any;
export function verifyEvidencePassport(...args: any[]): any;
export function verifyEvidencePassportOnLedger(...args: any[]): any;
export function verifyReceipt(...args: any[]): any;
export function verifySettlement(...args: any[]): any;
export function verifySignedReceipt(...args: any[]): any;
export function verifySigningAuthorization(...args: any[]): any;
export const BATCH_ENTRY_RESULTS: readonly string[];
export const TIMELINE_STATUSES: readonly string[];
export const RECONCILIATION_STATUSES: readonly string[];
export const EXCEPTION_DECISIONS: readonly string[];
export const EXCEPTION_STATUSES: readonly string[];
export function validateBatchSafety(...args: any[]): any;
export function buildEvidenceTimeline(...args: any[]): any;
export function reconcileBatch(...args: any[]): any;
export class ExceptionQueue { constructor(...args: any[]); [key: string]: any; }
export class PostgresExceptionQueue { constructor(...args: any[]); [key: string]: any; }
export const POSTGRES_EXCEPTION_QUEUE_SCHEMA_SQL: string;
export function auditCsv(...args: any[]): any;
export function exportAuditEvidence(...args: any[]): any;
export function verifyAuditEvidence(...args: any[]): any;
