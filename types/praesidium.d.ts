// TypeScript declarations for the Stellar Praesidium core public API
// (Protect / Recover / Verify only; src/index.mjs). The core facade
// (PraesidiumClient + obligation/decision/store types) is fully
// typed below; the wider engine inventory keeps open shapes.
// See docs/INTERFACES.md.
type AnyRecord = { [key: string]: unknown };
export interface Payout {
  sender?: string; destination: string; asset: string; amount: string;
  memo?: string; idempotencyKey?: string | null;
  [key: string]: unknown;
}

// --- Core facade types (PROTECT / RECOVER / Verify) ----------------
// Real shapes for the adoptable surface: PraesidiumClient, the
// obligation input/record, decision unions and the store contract.
// Everything below this block is the wider engine inventory.
// ALWAYS await client calls: the memory/file stores answer
// synchronously, PostgreSQL returns promises (MaybePromise), and
// awaiting code is correct on both.
export type MaybePromise<T> = T | Promise<T>;
export type Decision =
  | 'ALLOW' | 'DUPLICATE' | 'CONFLICT' | 'HOLD' | 'UNKNOWN';
export type RecoveryDecision =
  | 'SAFE_TO_RETRY' | 'DO_NOT_RETRY' | 'WAIT_FOR_VERIFICATION'
  | 'REQUIRES_OPERATOR_REVIEW';
export type ObligationStatus =
  | 'CREATED' | 'VALIDATED' | 'AUTHORIZED' | 'SUBMITTED'
  | 'CONFIRMED' | 'FAILED' | 'UNKNOWN' | 'EXPIRED' | 'CANCELLED';
export type SettlementAssurance =
  | 'NOT_VERIFIED' | 'RECEIPT_BOUND' | 'LEDGER_VERIFIED';

/** What an operator registers: identity = tenant + businessReference. */
export interface ObligationInput {
  tenantId: string;
  applicationId?: string;
  businessReference: string;
  /** Alias of businessReference; must match it when both are given. */
  obligationId?: string;
  payer: string;
  beneficiary: string;
  /** 'XLM' or 'CODE:ISSUER' (issuer is part of asset identity). */
  asset: string;
  /** Decimal string, stroop-exact (max 7 decimal places). */
  amount: string;
  network?: 'testnet' | 'mainnet' | string;
  memo?: string;
  memoType?: 'none' | 'text' | 'id' | 'hash' | 'return';
  expiresAtMs?: number | null;
  policyVersion?: string;
}

export interface Obligation {
  schema: string;
  id: string;
  tenantId: string;
  applicationId: string;
  businessReference: string;
  payer: string;
  beneficiary: string;
  asset: string;
  amountStroops: string;
  network: string;
  memo: string;
  memoType: string;
  expiresAtMs: number | null;
  policyVersion: string;
  createdAtMs: number;
  version: number;
  status: ObligationStatus;
  payloadHash: string;
  obligationHash: string;
  attemptRefs: Array<{ channel: string; decision: Decision;
    receiptHash: string; atMs: number }>;
  settlementRefs: Array<{ hash: string; ledger: number }>;
  amendments: Array<{ version: number; changedFields: string[];
    reason: string; atMs: number; previousHash: string }>;
}

export interface DecisionReceipt {
  format: string;
  seq: number;
  intentId: string;
  canonicalPayloadHash: string;
  decision: Decision;
  reasonCode: string;
  channel: string | null;
  conflictFields: string[];
  evidenceRefs: string[];
  ledgerRef: { hash: string; ledger: number } | null;
  timestampMs: number;
  prevReceiptHash: string;
  receiptHash: string;
}

/** Result of authorizeAttempt / evaluateAttempt. ALLOW is the one
 *  execution claim; only its holder may sign (outside Praesidium). */
export interface AttemptResult {
  decision: Decision;
  reasonCode?: string;
  code?: string;
  errors?: string[];
  intentId?: string;
  canonicalPayloadHash?: string;
  conflictFields?: string[];
  claimId?: string | null;
  generation?: number | null;
  state?: string | null;
  created?: boolean;
  obligation?: Obligation;
  receipt?: DecisionReceipt;
}

export type CreateObligationResult =
  | { ok: true; obligation: Obligation; idempotent?: boolean }
  | { ok: false; code: string; errors: string[] };
export type ValidateObligationResult =
  | { ok: true; obligation: Obligation }
  | { ok: false; code: string; errors: string[] };

export interface TransitionResult {
  ok: boolean;
  decision: Decision;
  reasonCode?: string;
  code?: string;
  recoveryOutcome?: string | null;
  state?: string | null;
  receipt?: DecisionReceipt;
}

export interface RecoveryResult {
  decision: RecoveryDecision;
  outcome: string;
  reasonCode: string;
  evidenceRefs: string[];
  ledgerRef: { hash: string; ledger: number } | null;
  retryAllowed: boolean;
  transition?: TransitionResult;
  code?: string;
}

export interface SettlementResult {
  status: 'VERIFIED' | 'UNVERIFIED' | 'FAILED';
  outcome: string;
  reasonCode?: string;
  code?: string;
  detail?: string;
  ledgerRef: { hash: string; ledger: number } | null;
  settlementAssurance: SettlementAssurance;
  receiptBound: boolean;
  ledgerVerified: boolean;
  /** True only for LEDGER_VERIFIED (Horizon-checked) settlement. */
  settlementProven: boolean;
  authenticity: string;
  evidenceSource?: string;
  operationIndex?: number;
  transition?: TransitionResult | null;
}

export interface AssuranceRecord {
  obligation: Obligation;
  guardRecord: { state: string; txHash?: string | null;
    ledger?: number | null; [key: string]: unknown } | null;
  receipts: DecisionReceipt[];
  chainHead: string | null;
  chainLength: number;
}

export interface EvidencePassport {
  format: string;
  exportedAtMs: number;
  redacted: boolean;
  obligation: Obligation;
  receipts: DecisionReceipt[];
  receiptManifest: { count: number; seqs: number[]; hashes: string[];
    chainHead: string | null; chainLength: number | null };
  settlement: { status: string;
    ledgerRef: { hash: string; ledger: number } | null };
  verification: string;
  passportHash: string;
}

export interface PassportVerification {
  ok: boolean;
  code?: string;
  detail: string;
  obligationId?: string;
  receipts?: number;
  integrity: 'VERIFIED' | 'FAILED';
  authenticity: string;
  settlement: string;
  settlementAssurance: SettlementAssurance;
  receiptBound: boolean;
  ledgerVerified: boolean;
  settlementProven: boolean;
}

/** Store contract behind PraesidiumClient. Coordination scope is
 *  the only difference between implementations: memory = one
 *  process, file = one host, PostgreSQL = shared across instances. */
export interface ObligationStore {
  isAsync?: boolean;
  init?: () => Promise<void>;
  create(obligation: Obligation): MaybePromise<CreateObligationResult>;
  get(id: string): MaybePromise<Obligation | null>;
  updateStatus(id: string, status: ObligationStatus):
    MaybePromise<Obligation | null>;
  authorize(id: string, opts?: { channel?: string; nowMs?: number }):
    MaybePromise<AttemptResult>;
  evaluate(candidate: Obligation,
    opts?: { channel?: string; nowMs?: number }):
    MaybePromise<AttemptResult>;
  transition(id: string, event: string,
    opts?: { claimId?: string | null; txHash?: string | null;
      evidence?: unknown; channel?: string; nowMs?: number }):
    MaybePromise<TransitionResult>;
  record(id: string): MaybePromise<AssuranceRecord | null>;
}

export interface LedgerEvidenceInput {
  found?: boolean;
  complete?: boolean;
  operationMatches?: boolean;
  successful?: boolean;
  hash?: string;
  ledger?: number;
  [key: string]: unknown;
}

export class PraesidiumClient {
  constructor(opts?: { store?: ObligationStore });
  readonly store: ObligationStore;
  static create(opts?: { store?: ObligationStore }):
    Promise<PraesidiumClient>;
  createObligation(input: ObligationInput,
    opts?: { nowMs?: number }): MaybePromise<CreateObligationResult>;
  validateObligation(idOrObligation: string | Obligation,
    opts?: { nowMs?: number }): MaybePromise<ValidateObligationResult>;
  authorizeAttempt(id: string,
    opts?: { channel?: string; nowMs?: number }):
    MaybePromise<AttemptResult>;
  evaluateAttempt(input: ObligationInput,
    opts?: { channel?: string; nowMs?: number }):
    MaybePromise<AttemptResult>;
  cancelAttempt(id: string, opts: { claimId: string;
    channel?: string; nowMs?: number }): MaybePromise<TransitionResult>;
  recordSubmission(id: string, opts: { claimId: string;
    txHash?: string | null; uncertain?: boolean;
    channel?: string; nowMs?: number }):
    MaybePromise<TransitionResult | { ok: true }>;
  resolveUnknown(id: string, evidence?: LedgerEvidenceInput,
    opts?: { channel?: string; nowMs?: number }):
    MaybePromise<RecoveryResult>;
  verifySettlement(id: string, evidence?: LedgerEvidenceInput,
    opts?: { channel?: string; nowMs?: number }):
    MaybePromise<SettlementResult>;
  verifySettlementOnLedger(id: string, hash: string,
    opts?: { channel?: string; nowMs?: number;
      [key: string]: unknown }): Promise<SettlementResult>;
  getAssuranceRecord(id: string):
    MaybePromise<AssuranceRecord | null | { ok: false; code: string }>;
  exportPassport(id: string, opts?: { redact?: boolean }):
    MaybePromise<EvidencePassport | null>;
}

// --- SDP reference adapter (compatibility example, not a partnership;
// SDP keeps disbursement/retry/submission) ---------------------------
/** Real SDP Payment JSON shape (subset the adapter reads). */
export interface SdpPayment {
  id?: string;
  external_payment_id?: string;
  amount: string;
  status?: string;
  sender_address: string;
  asset?: { code?: string; issuer?: string | null };
  receiver_wallet?: { stellar_address: string; stellar_memo?: string };
  [key: string]: unknown;
}
export interface SdpProtectResult {
  obligation: ObligationInput;
  authorization: AttemptResult;
  decision: Decision;
}
export interface SdpReferenceAdapter {
  readonly client: PraesidiumClient;
  /** Async on every store (PostgreSQL included) — always await. */
  protectDisbursement(payment: SdpPayment,
    opts: { tenantId: string; channel?: string }):
    Promise<SdpProtectResult>;
  observeOutcome(payment: SdpPayment, ledgerEvidence?: unknown):
    { status: string; detail: string };
}
export function mapSdpPaymentToObligation(payment: SdpPayment,
  opts: { tenantId: string }): ObligationInput;
export function createSdpReferenceAdapter(
  client?: PraesidiumClient): SdpReferenceAdapter;

export function addressKind(...args: any[]): any;
export function amendObligation(obligation: Obligation,
  changes?: Partial<ObligationInput> & { sender?: string;
    destination?: string },
  opts?: { authorized?: boolean; reason?: string | null;
    nowMs?: number }): CreateObligationResult & { changed?: string[] };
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
export function createObligation(input: ObligationInput,
  opts?: { nowMs?: number }): CreateObligationResult;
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
export function exportEvidencePassport(opts: { obligation: Obligation;
  receipts?: DecisionReceipt[]; settlement?: EvidencePassport['settlement'];
  redact?: boolean; exportedAtMs?: number; chainHead?: string | null;
  chainLength?: number | null }): EvidencePassport;
export function fetchAccount(...args: any[]): any;
export function fetchDualLedgerEvidence(...args: any[]): any;
export function fetchHorizonSettlement(...args: any[]): any;
export function fetchLedgerEvidence(...args: any[]): any;
export function fetchLedgerEvidenceWithFallback(...args: any[]): any;
export function fetchSettlementProof(...args: any[]): any;
export function fetchTx(...args: any[]): any;
export class FileGuardStore { constructor(...args: any[]); [key: string]: any; }
export class FileIntentStore { constructor(...args: any[]); [key: string]: any; }
export class FileObligationStore implements ObligationStore {
  constructor(file: string);
  isAsync: boolean;
  create(o: Obligation): CreateObligationResult;
  get(id: string): Obligation | null;
  updateStatus(id: string, status: ObligationStatus): Obligation | null;
  authorize(id: string, opts?: { channel?: string; nowMs?: number }): AttemptResult;
  evaluate(candidate: Obligation, opts?: { channel?: string; nowMs?: number }): AttemptResult;
  transition(id: string, event: string, opts?: object): TransitionResult;
  record(id: string): AssuranceRecord | null;
}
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
export class MemoryObligationStore implements ObligationStore {
  constructor();
  isAsync: boolean;
  create(o: Obligation): CreateObligationResult;
  get(id: string): Obligation | null;
  updateStatus(id: string, status: ObligationStatus): Obligation | null;
  authorize(id: string, opts?: { channel?: string; nowMs?: number }): AttemptResult;
  evaluate(candidate: Obligation, opts?: { channel?: string; nowMs?: number }): AttemptResult;
  transition(id: string, event: string, opts?: object): TransitionResult;
  record(id: string): AssuranceRecord | null;
  receipts(): DecisionReceipt[];
}
export const NETWORK: string;
export function networkFromPassphrase(...args: any[]): any;
export const OBLIGATION_LIFECYCLE: readonly string[];
export const OBLIGATION_SCHEMA: string;
export function parseEnvBoolean(...args: any[]): any;
export const PASSPORT_FORMAT: string;
export function permissiveWarnings(...args: any[]): any;
export const POSITIONING: string;
export const POSTGRES_OBLIGATION_SCHEMA_SQL: string;
export class PostgresObligationStore implements ObligationStore {
  constructor(client: unknown, opts?: { logger?: unknown });
  isAsync: boolean;
  init(): Promise<void>;
  create(o: Obligation): Promise<CreateObligationResult>;
  get(id: string): Promise<Obligation | null>;
  updateStatus(id: string, status: ObligationStatus): Promise<Obligation | null>;
  authorize(id: string, opts?: { channel?: string; nowMs?: number }): Promise<AttemptResult>;
  evaluate(candidate: Obligation, opts?: { channel?: string; nowMs?: number }): Promise<AttemptResult>;
  transition(id: string, event: string, opts?: object): Promise<TransitionResult>;
  record(id: string): Promise<AssuranceRecord | null>;
}
export function preflight(...args: any[]): any;
export function receipt(...args: any[]): any;
export const RECEIPT_STATUSES: readonly string[];
export function receiptDigest(...args: any[]): any;
export class ReceiptReplayRegistry { constructor(...args: any[]); [key: string]: any; }
export function recover(...args: any[]): any;
export const RECOVERY_DECISIONS: readonly string[];
export const RECOVERY_MACHINE_STATES: readonly string[];
export const RECOVERY_OUTCOMES: readonly string[];
export function recoveryDecision(record: unknown,
  evidence?: LedgerEvidenceInput): RecoveryResult;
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
export function validateObligation(obligation: Obligation,
  opts?: { nowMs?: number }): ValidateObligationResult;
export function validatePaymentInput(...args: any[]): any;
export const VERIFIER_STATUSES: readonly string[];
export function verifyBeforeSigning(...args: any[]): any;
export function verifyBeforeSigningAsync(...args: any[]): any;
export function verifyChain(...args: any[]): any;
export function verifyDecisionChain(receipts: DecisionReceipt[],
  opts?: { expectedHead?: string | null; expectedLength?: number | null }):
  { ok: boolean; length?: number; head?: string; detail?: string };
export function verifyDecisionReceipt(...args: any[]): any;
export function verifyEvidence(...args: any[]): any;
export function verifyEvidencePassport(passport: EvidencePassport): PassportVerification;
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

export const SHADOW_REPLAY_LABEL: string;
export interface ShadowReplayRow { obligationId: string; channel: string;
  payer: string; beneficiary: string; amount: string; asset: string;
  outcome: string | null; }
export interface ShadowReplayReport { kind: string; version: number;
  generatedAt: string; label: string; mode: string; dataResidency: string;
  pilot: 0; custody: string; signed: boolean; submitted: boolean;
  rows: number; obligations: number;
  before: Record<string, number>;
  after: Record<string, number> & { decisions: Array<{ obligationId: string;
    channel: string; amount: string; decision: string }> };
  delta: { duplicateExecutionsPrevented: number; note: string };
  reportHash: string; }
export function parseShadowReplayCsv(text: string): ShadowReplayRow[];
export function runShadowReplay(rows: Array<ShadowReplayRow | Record<string, string>>,
  opts?: { tenantId?: string; applicationId?: string;
    now?: () => Date }): ShadowReplayReport;
export function shadowReplayReportHash(report: ShadowReplayReport): string;
export function verifyShadowReplayReport(report: ShadowReplayReport):
  { ok: boolean; code: string; authenticity?: string };
export function formatShadowReplayMarkdown(report: ShadowReplayReport): string;
