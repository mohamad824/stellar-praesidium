// Shadow replay on the operator's OWN payout-attempt dataset.
// Core, browser-safe, local-only: rows are parsed and replayed in
// the caller's process/browser; nothing is uploaded or stored.
//
// The operator supplies their historical payout attempts (CSV or JSON):
// one row per execution attempt, in the order they happened. The same
// rows are replayed twice — BEFORE (no protection: every attempt
// executes, duplicates and conflicts included) and AFTER (through the
// real PraesidiumClient obligation guard: one ALLOW per obligation,
// DUPLICATE/CONFLICT blocked, UNKNOWN held). The report is hash-sealed
// so it can be checked later (verifyShadowReplayReport).
//
// Honesty rules: this is a replay of operator-supplied rows, labelled
// OPERATOR-SUPPLIED DATA. It is not a pilot, not a customer, and the
// blocked exposure is not realized savings — whether a blocked
// duplicate would have settled and stayed unrecovered is exactly the
// duplicateLossProbability assumption in the ROI engine. Pilot count
// stays 0 until a real operator gates a real payout. No custody, no
// keys (secret keys in rows are refused), nothing signed/submitted.
import { PraesidiumClient } from './obligation.mjs';
import { sha256Hex } from './sha256.mjs';
import { amountStroops as stroopsExact } from './cross-channel-intent.mjs';

export const SHADOW_REPLAY_LABEL =
  'OPERATOR-SUPPLIED DATA shadow replay, local-only (before vs after '
  + 'Praesidium guard); not a pilot, not a customer, blocked exposure '
  + 'is not realized savings; pilot 0 until a real operator gates a '
  + 'real payout';
export const PILOT_DATASET_LABEL = SHADOW_REPLAY_LABEL;

const SECRET_RE = /^S[A-Z2-7]{55}$/;
const COLUMNS = ['obligation_id', 'channel', 'payer', 'beneficiary',
  'amount', 'asset', 'outcome'];
const CHANNELS = ['api', 'worker-retry', 'manual-retry', 'scheduled-retry',
  'recovery', 'other'];

function refuseSecret(value, where) {
  if (typeof value === 'string' && SECRET_RE.test(value.trim()))
    throw new Error(`${where}: secret key refused — keys never enter `
      + 'Praesidium; supply payout attempts only');
}

export function normalizeDatasetRow(row = {}, where = 'row') {
  for (const [k, v] of Object.entries(row)) refuseSecret(v, `${where}.${k}`);
  const obligationId = String(row.obligation_id ?? row.obligationId
    ?? row.business_reference ?? row.businessReference ?? '').trim();
  if (!obligationId || /\s/.test(obligationId))
    throw new Error(`${where}: obligation_id is required (no spaces) — `
      + 'it is the business identity duplicates are recognised by');
  const channel = String(row.channel ?? 'api').trim().toLowerCase();
  if (!CHANNELS.includes(channel))
    throw new Error(`${where}: channel must be one of `
      + `${CHANNELS.join('|')}, got "${row.channel}"`);
  const payer = String(row.payer ?? '').trim();
  const beneficiary = String(row.beneficiary ?? '').trim();
  if (!payer || !beneficiary)
    throw new Error(`${where}: payer and beneficiary Stellar addresses `
      + 'are required (no address is fabricated for you)');
  const amount = String(row.amount ?? '').trim();
  if ((stroopsExact(amount) ?? 0n) <= 0n)
    throw new Error(`${where}: amount must be a positive decimal with `
      + 'at most 7 decimal places');
  const asset = String(row.asset ?? 'XLM').trim() || 'XLM';
  const outcome = String(row.outcome ?? '').trim().toLowerCase();
  if (!['', 'settled', 'unknown', 'failed'].includes(outcome))
    throw new Error(`${where}: outcome must be settled|unknown|failed `
      + 'or empty');
  return { obligationId, channel, payer, beneficiary, amount, asset,
    outcome: outcome || null };
}

// Minimal CSV reader (header required, quoted fields, CRLF tolerated).
// Unknown columns are refused fail-closed rather than silently dropped.
export function parseShadowReplayCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  // Excel exports carry a UTF-8 BOM; without stripping it the first
  // header cell never matches and a real operator file is refused.
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (quoted) throw new Error('csv: unterminated quoted field');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const lines = rows.filter(r => r.some(f => f.trim() !== ''));
  if (!lines.length) throw new Error('csv: empty file (header row required)');
  const header = lines[0].map(h => h.trim().toLowerCase());
  if (new Set(header).size !== header.length)
    throw new Error('csv: duplicate column in header — refusing to '
      + 'guess which one wins');
  for (const h of header)
    if (!COLUMNS.includes(h))
      throw new Error(`csv: unknown column "${h}" `
        + `(allowed: ${COLUMNS.join(', ')})`);
  for (const required of ['obligation_id', 'payer', 'beneficiary', 'amount'])
    if (!header.includes(required))
      throw new Error(`csv: header must include "${required}"`);
  const out = lines.slice(1).map((cells, i) => {
    if (cells.length > header.length)
      throw new Error(`csv row ${i + 2}: ${cells.length} fields for `
        + `${header.length} columns`);
    const obj = {};
    header.forEach((h, j) => { obj[h] = (cells[j] ?? '').trim(); });
    return normalizeDatasetRow(obj, `csv row ${i + 2}`);
  });
  if (!out.length) throw new Error('csv: no data rows');
  return out;
}

const termsKey = (r) => [r.payer, r.beneficiary, r.asset,
  stroopsExact(r.amount)?.toString() ?? 'invalid'].join('|');
// Monetary sums accumulate in exact stroops (BigInt); converted to a
// decimal number only for the report fields at the end.
const stroopsToNumber = st => Number(
  `${st / 10000000n}.${String(st % 10000000n).padStart(7, '0')}`);

/** Replay operator rows before/after. Deterministic; same rows in,
 *  same report out (generatedAt aside, excluded from the hash). */
export function runShadowReplay(rows, { tenantId = 'operator-pilot',
  applicationId = 'payouts', now = () => new Date() } = {}) {
  if (!Array.isArray(rows) || !rows.length)
    throw new Error('dataset is empty — supply at least one payout attempt row');
  const normalized = rows.map((r, i) =>
    (r && 'obligationId' in r && 'channel' in r && 'outcome' in r)
      ? normalizeDatasetRow({ obligation_id: r.obligationId,
          channel: r.channel, payer: r.payer,
          beneficiary: r.beneficiary, amount: r.amount, asset: r.asset,
          outcome: r.outcome ?? '' }, `row ${i + 1}`)
      : normalizeDatasetRow(r, `row ${i + 1}`));

  // BEFORE: no protection — every attempt is submitted. An attempt
  // the operator records as outcome=failed moved no money: it is
  // not executed value, it does not establish the duplicate basis,
  // and the retry after it is legitimate, not a duplicate the guard
  // "prevented" (28 Dec 2026 audit — counting it overstated both
  // executed value and prevented exposure).
  const seenTerms = new Map();
  const before = { attempts: normalized.length, executed: 0,
    failedAttempts: 0,
    duplicateExecutions: 0, duplicateExposure: 0n,
    conflictingExecutions: 0, unknownOutcomes: 0, executedValue: 0n };
  for (const r of normalized) {
    if (r.outcome === 'failed') { before.failedAttempts++; continue; }
    before.executed++;
    before.executedValue += stroopsExact(r.amount) ?? 0n;
    if (r.outcome === 'unknown') before.unknownOutcomes++;
    const prior = seenTerms.get(r.obligationId);
    if (prior === undefined) seenTerms.set(r.obligationId, termsKey(r));
    else if (prior === termsKey(r)) {
      before.duplicateExecutions++;
      before.duplicateExposure += stroopsExact(r.amount) ?? 0n;
    } else before.conflictingExecutions++;
  }

  // AFTER: the real obligation guard decides every attempt. A
  // proven-failed attempt (operator-asserted outcome=failed; rows
  // carry no ledger hash, so no failure evidence is fabricated)
  // releases the obligation for a legitimate retry: the next
  // presentation is evaluated as a fresh claim epoch, exactly as
  // recovery would authorize it after proven failure. A failed
  // attempt that the guard blocks as DUPLICATE changes nothing.
  const client = new PraesidiumClient();
  const epoch = new Map();
  const after = { attempts: normalized.length, allowed: 0,
    failedAttempts: 0, legitimateRetriesAllowed: 0,
    duplicatesBlocked: 0, blockedDuplicateExposure: 0n, conflicts: 0,
    unknownHeld: 0, unknownRetriesBlocked: 0, decisions: [] };
  for (const r of normalized) {
    const e = epoch.get(r.obligationId) ?? 0;
    const reference = e === 0 ? r.obligationId
      : `${r.obligationId}#after-proven-failure-${e}`;
    const made = client.createObligation({ tenantId, applicationId,
      businessReference: reference, payer: r.payer,
      beneficiary: r.beneficiary, asset: r.asset, amount: r.amount });
    if (!made.ok && made.code === 'OBLIGATION_CONFLICT') {
      // Same business identity, changed material details: the guard's
      // CONFLICT decision, held for operator review — never executed.
      after.conflicts++;
      after.decisions.push({ obligationId: r.obligationId,
        channel: r.channel, amount: r.amount, decision: 'CONFLICT' });
      continue;
    }
    if (!made.ok)
      throw new Error(`obligation ${r.obligationId}: `
        + `${made.code} ${(made.errors ?? []).join('; ')}`);
    const auth = client.authorizeAttempt(made.obligation.id,
      { channel: r.channel });
    after.decisions.push({ obligationId: r.obligationId,
      channel: r.channel, amount: r.amount, decision: auth.decision });
    if (auth.decision === 'ALLOW') {
      after.allowed++;
      if (e > 0) after.legitimateRetriesAllowed++;
      if (r.outcome === 'failed') {
        after.failedAttempts++;
        epoch.set(r.obligationId, e + 1);
      }
      if (r.outcome === 'unknown') {
        client.recordSubmission(made.obligation.id,
          { claimId: auth.claimId, uncertain: true, channel: r.channel });
        after.unknownHeld++;
      }
    } else if (auth.decision === 'DUPLICATE') {
      after.duplicatesBlocked++;
      after.blockedDuplicateExposure += stroopsExact(r.amount) ?? 0n;
    } else if (auth.decision === 'CONFLICT') after.conflicts++;
    else if (auth.decision === 'UNKNOWN' || auth.decision === 'HOLD') {
      // Retry while the original outcome is uncertain: blocked and
      // held for ledger evidence, never blind-resent.
      after.unknownRetriesBlocked++;
      after.blockedDuplicateExposure += stroopsExact(r.amount) ?? 0n;
    }
  }
  // Monetary fields stay stroop-exact: rounding to 2 decimals here
  // would erase sub-cent exposure (1 stroop reported as 0).
  for (const o of [before, after])
    for (const k of Object.keys(o))
      if (typeof o[k] === 'bigint') o[k] = stroopsToNumber(o[k]);

  const report = {
    kind: 'stellar-praesidium-self-service-pilot-dataset-report',
    version: 2,
    generatedAt: now().toISOString(),
    label: SHADOW_REPLAY_LABEL,
    mode: 'shadow-replay-local',
    dataResidency: 'local-only — rows never uploaded or stored by Praesidium',
    pilot: 0, custody: 'none', signed: false, submitted: false,
    rows: normalized.length,
    obligations: new Set(normalized.map(r => r.obligationId)).size,
    before, after,
    delta: {
      duplicateExecutionsPrevented: before.duplicateExecutions
        - 0,
      note: 'blocked exposure is exposure stopped, not realized '
        + 'savings; expected loss needs the duplicateLossProbability '
        + 'assumption (see calculateRoi)',
    },
  };
  report.reportHash = shadowReplayReportHash(report);
  return report;
}

export function shadowReplayReportHash(report) {
  const { generatedAt, reportHash, ...core } = report;
  return sha256Hex(JSON.stringify(core));
}

/** Recompute the seal; any edited number breaks it. Integrity only —
 *  it does not prove the rows were real (AUTHENTICITY_UNVERIFIED). */
export function verifyShadowReplayReport(report) {
  if (!report || report.kind
      !== 'stellar-praesidium-self-service-pilot-dataset-report')
    return { ok: false, code: 'UNKNOWN_REPORT_KIND' };
  const ok = typeof report.reportHash === 'string'
    && shadowReplayReportHash(report) === report.reportHash;
  return { ok, code: ok ? 'INTEGRITY_VERIFIED' : 'HASH_MISMATCH',
    authenticity: 'AUTHENTICITY_UNVERIFIED — hash proves the report '
      + 'was not edited after generation, not that the supplied rows '
      + 'were real payouts' };
}

export function formatShadowReplayMarkdown(report) {
  const b = report.before, a = report.after;
  return [
    '# Shadow replay — your dataset, before vs after (local-only)',
    '',
    `Generated: ${report.generatedAt} · Rows: ${report.rows} · `
      + `Obligations: ${report.obligations}`,
    '',
    `> ${report.label}.`,
    '',
    '| | Before (no protection) | After (Praesidium guard) |',
    '|---|---|---|',
    `| Attempts | ${b.attempts} | ${a.attempts} |`,
    `| Executed / allowed | ${b.executed} executed | ${a.allowed} allowed |`,
    `| Duplicate executions | ${b.duplicateExecutions} `
      + `(exposure ${b.duplicateExposure}) | 0 — `
      + `${a.duplicatesBlocked + a.unknownRetriesBlocked} blocked `
      + `(exposure stopped ${a.blockedDuplicateExposure}) |`,
    `| Conflicting executions | ${b.conflictingExecutions} | `
      + `${a.conflicts} CONFLICT held |`,
    `| Proven-failed attempts | ${b.failedAttempts ?? 0} `
      + `(no money moved; retry legitimate) | `
      + `${a.failedAttempts ?? 0} failed, `
      + `${a.legitimateRetriesAllowed ?? 0} legitimate retries allowed |`,
    `| UNKNOWN outcomes | ${b.unknownOutcomes} (blind-retry risk) | `
      + `${a.unknownHeld} held, retry blocked |`,
    '',
    report.delta.note + '.',
    '',
    `Report hash (integrity seal): \`${report.reportHash}\` — verify `
      + 'with verifyShadowReplayReport(). Authenticity of the supplied '
      + 'rows is AUTHENTICITY_UNVERIFIED.',
    '',
  ].join('\n');
}

// Backwards-compatible aliases (pre-promotion internal names).
export const parsePilotDatasetCsv = parseShadowReplayCsv;
export const runPilotDataset = runShadowReplay;
export const pilotDatasetReportHash = shadowReplayReportHash;
export const verifyPilotDatasetReport = verifyShadowReplayReport;
export const formatPilotDatasetMarkdown = formatShadowReplayMarkdown;
