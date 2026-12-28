//! Cross-Channel Payment Intent Protection — Rust decision mirror.
//!
//! This module is the Rust authoritative specification of the same
//! semantics the JavaScript orchestration layer executes
//! (`src/cross-channel-intent.mjs`): canonical payment-intent
//! identity (business obligation, never amount+recipient similarity,
//! never transaction hash / request id), explicit fail-closed
//! decisions (ALLOW / DUPLICATE / CONFLICT / HOLD / UNKNOWN),
//! evidence-based recovery outcomes, and proof-carrying decision
//! receipts (hash-chained, verifiable without the UI).
//!
//! Parity is not claimed by assertion: both implementations consume
//! the SAME deterministic fixtures
//! (`test-vectors/intent-differential.json`) in their test suites
//! (JS `test/intent-differential.test.mjs`, Rust
//! `rust/tests/intent_differential.rs`). Canonicalization, amount
//! normalization (stroops, int64 bound), asset/issuer normalization,
//! StrKey destination validation (base32 + CRC16-XModem), decision
//! semantics, recovery semantics and receipt hashing must agree
//! byte-for-byte on those fixtures or a suite fails.
//!
//! Explicit boundaries (not parity-proven): coordination/storage
//! (memory/file/PostgreSQL stores) is JavaScript-side; this kernel
//! decides, it does not persist. Fixtures are ASCII; id/memo length
//! is measured in UTF-16 code units in both implementations, but
//! non-ASCII whitespace classification in ids is not fixture-proven.
//! No custody, no keys, no signing, no submission.

use crate::assurance::{canonical_json, Json, GENESIS_HASH};
use crate::receipt::sha256_hex;
use std::collections::BTreeMap;

pub const INTENT_DECISIONS: [&str; 5] = ["ALLOW", "DUPLICATE", "CONFLICT", "HOLD", "UNKNOWN"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IntentInput {
    pub tenant_id: String,
    pub obligation_id: String,
    pub sender: String,
    pub destination: String,
    pub asset: String,
    pub amount: String,
    pub network: Option<String>,
    pub memo: Option<String>,
    pub memo_type: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CanonicalIntent {
    pub tenant_id: String,
    pub obligation_id: String,
    pub sender: String,
    pub destination: String,
    pub asset: String,
    pub amount_stroops: i64,
    pub network: String,
    pub memo: String,
    pub memo_type: String,
}

fn clean_id(v: &str) -> bool {
    let units = v.encode_utf16().count();
    !v.is_empty()
        && units <= 256
        && !v
            .chars()
            .any(|c| c.is_whitespace() || (c as u32) < 0x20 || c as u32 == 0x7f)
}

/// Exact stroops for a Stellar amount string, mirroring the JS
/// `amountStroops`: `(0|[1-9]\d*)(\.\d{1,7})?`, positive, int64-bound.
/// Stricter than the kernel's generic `parse_stroops` (which accepts
/// negatives for diagnosis math): an intent amount is never negative,
/// never zero, never leading-zero padded.
pub fn amount_stroops(amount: &str) -> Option<i64> {
    let (whole, frac) = match amount.split_once('.') {
        Some((w, f)) => (w, Some(f)),
        None => (amount, None),
    };
    if whole.is_empty() || !whole.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    if whole.len() > 1 && whole.starts_with('0') {
        return None;
    }
    let frac = match frac {
        None => "",
        Some(f) => {
            if f.is_empty() || f.len() > 7 || !f.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            f
        }
    };
    let whole: i128 = whole.parse().ok()?;
    let mut padded = frac.to_string();
    while padded.len() < 7 {
        padded.push('0');
    }
    let frac: i128 = padded.parse().ok()?;
    let stroops = whole.checked_mul(10_000_000)?.checked_add(frac)?;
    if stroops > 0 && stroops <= i64::MAX as i128 {
        Some(stroops as i64)
    } else {
        None
    }
}

fn base32_decode(s: &str) -> Option<Vec<u8>> {
    let mut bits = 0u32;
    let mut value = 0u32;
    let mut out = Vec::new();
    for ch in s.chars() {
        let idx = match ch {
            'A'..='Z' => ch as u32 - 'A' as u32,
            '2'..='7' => ch as u32 - '2' as u32 + 26,
            _ => return None,
        };
        value = (value << 5) | idx;
        bits += 5;
        if bits >= 8 {
            out.push((value >> (bits - 8)) as u8);
            bits -= 8;
        }
    }
    if bits >= 5 || (value & ((1u32 << bits) - 1)) != 0 {
        return None;
    }
    Some(out)
}

fn crc16_xmodem(bytes: &[u8]) -> u16 {
    let mut crc: u16 = 0;
    for &b in bytes {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }
    crc
}

/// StrKey kind after checksum validation, mirroring JS `strKeyKind`.
pub fn str_key_kind(address: &str) -> Option<&'static str> {
    if address.is_empty()
        || !address
            .chars()
            .all(|c| c.is_ascii_uppercase() || ('2'..='7').contains(&c))
    {
        return None;
    }
    let raw = base32_decode(address)?;
    if raw.len() < 3 {
        return None;
    }
    let (kind, payload) = match raw[0] {
        48 => ("account", 32usize),
        96 => ("muxed", 40),
        16 => ("contract", 32),
        144 => ("secret", 32),
        _ => return None,
    };
    if raw.len() != 1 + payload + 2 {
        return None;
    }
    let body = &raw[..raw.len() - 2];
    let got = raw[raw.len() - 2] as u16 | ((raw[raw.len() - 1] as u16) << 8);
    if crc16_xmodem(body) == got {
        Some(kind)
    } else {
        None
    }
}

fn valid_destination(destination: &str, allow_muxed: bool) -> bool {
    if destination.is_empty() || destination.trim() != destination {
        return false;
    }
    match str_key_kind(destination) {
        Some("account") => true,
        Some("muxed") => allow_muxed,
        _ => false,
    }
}

/// Asset label "XLM" (native) or "CODE:ISSUER", mirroring JS
/// `validateAssetLabel`. Codes are case-sensitive.
fn valid_asset_label(label: &str) -> Option<String> {
    if label.is_empty() {
        return None;
    }
    let parts: Vec<&str> = label.split(':').collect();
    if parts.len() > 2 {
        return None;
    }
    let code = parts[0];
    if code.is_empty() || code.len() > 12 || !code.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return None;
    }
    match parts.get(1) {
        None => {
            if code == "XLM" {
                Some("XLM".to_string())
            } else {
                None
            }
        }
        Some(issuer) => {
            if str_key_kind(issuer) == Some("account") {
                Some(format!("{code}:{issuer}"))
            } else {
                None
            }
        }
    }
}

fn obj(pairs: Vec<(&str, Json)>) -> Json {
    Json::Obj(
        pairs
            .into_iter()
            .map(|(k, v)| (k.to_string(), v))
            .collect::<BTreeMap<_, _>>(),
    )
}

/// Canonicalize one payment intent exactly as JS
/// `canonicalPaymentIntent`. Returns (canonical, intent_id,
/// canonical_payload_hash) or the list of validation errors —
/// malformed input never canonicalizes.
pub fn canonical_payment_intent(
    input: &IntentInput,
) -> Result<(CanonicalIntent, String, String), Vec<String>> {
    let mut errors: Vec<String> = Vec::new();
    if !clean_id(&input.tenant_id) {
        errors.push("tenantId is required".into());
    }
    if !clean_id(&input.obligation_id) {
        errors.push("obligationId is required".into());
    }
    if !valid_destination(&input.sender, false) {
        errors.push("sender is not a valid G... account".into());
    }
    if !valid_destination(&input.destination, true) {
        errors.push("destination is not a valid Stellar address".into());
    }
    let asset = valid_asset_label(&input.asset);
    if asset.is_none() {
        errors.push("asset label is invalid".into());
    }
    let stroops = amount_stroops(&input.amount);
    if stroops.is_none() {
        errors.push("amount must be a positive Stellar amount".into());
    }
    let network = input.network.clone().unwrap_or_else(|| "testnet".into());
    if network != "testnet" && network != "public" {
        errors.push("network must be testnet or public".into());
    }
    // Memo type AND value are bound, mirroring JS normalizeMemo:
    // an id/hash/return memo is a different payload from a text
    // memo that prints alike. id normalizes through u64 (leading
    // zeros are the same memo); hash/return are 32 bytes as hex.
    let raw_memo = input.memo.clone().unwrap_or_default();
    let memo_type = input.memo_type.clone().unwrap_or_else(|| {
        if raw_memo.is_empty() {
            "none".into()
        } else {
            "text".into()
        }
    });
    let memo = match memo_type.as_str() {
        "none" => {
            if !raw_memo.is_empty() {
                errors.push("memo present but memoType is none".into());
            }
            String::new()
        }
        "text" => {
            if raw_memo.len() > 28 {
                errors.push("text memo exceeds 28 bytes".into());
            }
            raw_memo.clone()
        }
        "id" => {
            let digits = !raw_memo.is_empty() && raw_memo.bytes().all(|b| b.is_ascii_digit());
            match digits.then(|| raw_memo.parse::<u64>()).transpose() {
                Ok(Some(v)) => v.to_string(),
                _ => {
                    errors.push("id memo must be an unsigned 64-bit integer".into());
                    raw_memo.clone()
                }
            }
        }
        "hash" | "return" => {
            if raw_memo.len() != 64 || !raw_memo.bytes().all(|b| b.is_ascii_hexdigit()) {
                errors.push(format!("{memo_type} memo must be 32 bytes of hex"));
            }
            raw_memo.to_ascii_lowercase()
        }
        _ => {
            errors.push("memoType must be one of none/text/id/hash/return".into());
            raw_memo.clone()
        }
    };
    if !errors.is_empty() {
        return Err(errors);
    }
    let canonical = CanonicalIntent {
        tenant_id: input.tenant_id.clone(),
        obligation_id: input.obligation_id.clone(),
        sender: input.sender.clone(),
        destination: input.destination.clone(),
        asset: asset.unwrap(),
        amount_stroops: stroops.unwrap(),
        network,
        memo,
        memo_type,
    };
    let intent_id = sha256_hex(
        format!(
            "praesidium/intent-id/v1\n{}",
            canonical_json(&obj(vec![
                ("tenantId", Json::Str(canonical.tenant_id.clone())),
                ("obligationId", Json::Str(canonical.obligation_id.clone())),
            ]))
        )
        .as_bytes(),
    );
    let payload_hash = sha256_hex(
        format!(
            "praesidium/intent-payload/v2\n{}",
            canonical_json(&obj(vec![
                ("tenantId", Json::Str(canonical.tenant_id.clone())),
                ("obligationId", Json::Str(canonical.obligation_id.clone())),
                ("sender", Json::Str(canonical.sender.clone())),
                ("destination", Json::Str(canonical.destination.clone())),
                ("asset", Json::Str(canonical.asset.clone())),
                (
                    "amountStroops",
                    Json::Str(canonical.amount_stroops.to_string())
                ),
                ("network", Json::Str(canonical.network.clone())),
                ("memo", Json::Str(canonical.memo.clone())),
                ("memoType", Json::Str(canonical.memo_type.clone())),
            ]))
        )
        .as_bytes(),
    );
    Ok((canonical, intent_id, payload_hash))
}

pub fn intent_conflict_fields(a: &CanonicalIntent, b: &CanonicalIntent) -> Vec<&'static str> {
    let mut fields = Vec::new();
    if a.sender != b.sender {
        fields.push("sender");
    }
    if a.destination != b.destination {
        fields.push("destination");
    }
    if a.asset != b.asset {
        fields.push("asset");
    }
    if a.amount_stroops != b.amount_stroops {
        fields.push("amountStroops");
    }
    if a.network != b.network {
        fields.push("network");
    }
    if a.memo != b.memo {
        fields.push("memo");
    }
    if a.memo_type != b.memo_type {
        fields.push("memoType");
    }
    fields
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExistingIntent {
    pub canonical: CanonicalIntent,
    pub state: String,
    pub generation: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IntentDecision {
    pub decision: &'static str,
    pub reason_code: &'static str,
    pub conflict_fields: Vec<&'static str>,
}

/// Pure decision reducer mirroring JS `decideIntent` (record
/// persistence is the store's job; semantics are identical).
pub fn decide_intent(existing: Option<&ExistingIntent>, canon: &CanonicalIntent) -> IntentDecision {
    let out = |decision, reason_code, conflict_fields| IntentDecision {
        decision,
        reason_code,
        conflict_fields,
    };
    let Some(existing) = existing else {
        return out("ALLOW", "FIRST_CLAIM", vec![]);
    };
    let conflict = intent_conflict_fields(&existing.canonical, canon);
    if !conflict.is_empty() {
        return out("CONFLICT", "PAYLOAD_CHANGED", conflict);
    }
    match existing.state.as_str() {
        "CLAIMED" => out("DUPLICATE", "ALREADY_CLAIMED", vec![]),
        "SUBMITTED" => out("DUPLICATE", "ALREADY_SUBMITTED", vec![]),
        "SETTLED" => out("DUPLICATE", "ALREADY_SETTLED", vec![]),
        "UNKNOWN" => out("UNKNOWN", "OUTCOME_UNCERTAIN_RETRY_FORBIDDEN", vec![]),
        "CANCELLED" => out("CONFLICT", "CANCELLED_INTENT_RESUBMITTED", vec![]),
        "FAILED_CONFIRMED" => out("HOLD", "RECOVERY_DECISION_REQUIRED", vec![]),
        "SAFE_TO_RETRY" => out("ALLOW", "RETRY_AFTER_PROVEN_FAILURE", vec![]),
        _ => out("HOLD", "UNRECOGNIZED_STATE_FAIL_CLOSED", vec![]),
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RecoveryEvidence {
    pub found: Option<bool>,
    pub complete: bool,
    pub operation_matches: bool,
    pub successful: Option<bool>,
    pub hash: Option<String>,
    pub ledger: Option<i64>,
    pub contradictory: bool,
    pub sources_agree: Option<bool>,
    pub complete_scan: bool,
    pub checks: Option<i64>,
    pub valid_before_ledger: Option<i64>,
    pub scanned_through_ledger: Option<i64>,
    pub observed_at_ms: Option<i64>,
}

fn is_hash(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Evidence-based recovery outcome mirroring JS `assessRecovery`.
/// A single "not found" proves nothing; SAFE_TO_RETRY requires a
/// ledger-included failure bound to the intent or a complete
/// multi-source absence scan past the validity window.
pub fn assess_recovery(has_record: bool, ev: &RecoveryEvidence) -> (&'static str, &'static str) {
    if !has_record {
        return ("UNKNOWN", "NO_INTENT_RECORD");
    }
    if ev.contradictory || ev.sources_agree == Some(false) {
        return ("UNKNOWN", "CONTRADICTORY_EVIDENCE");
    }
    match ev.found {
        Some(true) => {
            if !ev.complete || !ev.operation_matches {
                return ("PENDING_RECONCILIATION", "INCOMPLETE_LEDGER_EVIDENCE");
            }
            let hash_ok = ev
                .hash
                .as_deref()
                .map(|h| is_hash(&h.to_lowercase()))
                .unwrap_or(false);
            let ledger_ok = ev.ledger.map(|l| l > 0).unwrap_or(false);
            if !hash_ok || !ledger_ok {
                return ("PENDING_RECONCILIATION", "MALFORMED_LEDGER_EVIDENCE");
            }
            match ev.successful {
                Some(true) => ("CONFIRMED_SUCCESS", "LEDGER_SETTLEMENT_BOUND_TO_INTENT"),
                Some(false) => ("CONFIRMED_FAILURE", "LEDGER_INCLUDED_FAILURE"),
                None => ("PENDING_RECONCILIATION", "SUCCESS_FLAG_UNPROVEN"),
            }
        }
        Some(false) => {
            let proven_absent = ev.complete_scan
                && ev.observed_at_ms.map(|t| t >= 0).unwrap_or(false)
                && ev.sources_agree == Some(true)
                && ev.checks.map(|c| c >= 2).unwrap_or(false)
                && match (ev.valid_before_ledger, ev.scanned_through_ledger) {
                    (Some(valid), Some(scanned)) => scanned >= valid,
                    _ => false,
                };
            if proven_absent {
                ("SAFE_TO_RETRY", "ABSENCE_PROVEN_PAST_VALIDITY_WINDOW")
            } else {
                ("UNKNOWN", "NOT_FOUND_ONCE_PROVES_NOTHING")
            }
        }
        None => ("PENDING_RECONCILIATION", "EVIDENCE_NOT_YET_COLLECTED"),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecisionReceiptFields {
    pub seq: i64,
    pub intent_id: Option<String>,
    pub canonical_payload_hash: Option<String>,
    pub decision: String,
    pub reason_code: String,
    pub channel: Option<String>,
    pub conflict_fields: Vec<String>,
    pub evidence_refs: Vec<String>,
    pub ledger_ref: Option<(String, i64)>,
    pub timestamp_ms: i64,
}

fn receipt_json(fields: &DecisionReceiptFields, prev_receipt_hash: &str) -> Json {
    let opt_str = |v: &Option<String>| v.clone().map(Json::Str).unwrap_or(Json::Null);
    obj(vec![
        ("format", Json::Str("praesidium/decision-receipt/v1".into())),
        ("seq", Json::Int(fields.seq)),
        ("intentId", opt_str(&fields.intent_id)),
        (
            "canonicalPayloadHash",
            opt_str(&fields.canonical_payload_hash),
        ),
        ("decision", Json::Str(fields.decision.clone())),
        ("reasonCode", Json::Str(fields.reason_code.clone())),
        ("channel", opt_str(&fields.channel)),
        (
            "conflictFields",
            Json::Arr(
                fields
                    .conflict_fields
                    .iter()
                    .map(|s| Json::Str(s.clone()))
                    .collect(),
            ),
        ),
        (
            "evidenceRefs",
            Json::Arr(
                fields
                    .evidence_refs
                    .iter()
                    .map(|s| Json::Str(s.clone()))
                    .collect(),
            ),
        ),
        (
            "ledgerRef",
            match &fields.ledger_ref {
                Some((hash, ledger)) => obj(vec![
                    ("hash", Json::Str(hash.clone())),
                    ("ledger", Json::Int(*ledger)),
                ]),
                None => Json::Null,
            },
        ),
        ("timestampMs", Json::Int(fields.timestamp_ms)),
        ("prevReceiptHash", Json::Str(prev_receipt_hash.to_string())),
    ])
}

/// Seal a proof-carrying decision receipt exactly as JS
/// `sealDecisionReceipt`; returns the receipt hash.
pub fn seal_decision_receipt(fields: &DecisionReceiptFields, prev_receipt_hash: &str) -> String {
    sha256_hex(
        format!(
            "praesidium/decision-receipt/v1\n{}",
            canonical_json(&receipt_json(fields, prev_receipt_hash))
        )
        .as_bytes(),
    )
}

/// Verify a decision receipt's integrity (decision vocabulary, hash
/// format, recomputed hash), mirroring JS `verifyDecisionReceipt`.
pub fn verify_decision_receipt(
    fields: &DecisionReceiptFields,
    prev_receipt_hash: &str,
    receipt_hash: &str,
) -> bool {
    INTENT_DECISIONS.contains(&fields.decision.as_str())
        && fields.seq >= 0
        && is_hash(prev_receipt_hash)
        && is_hash(receipt_hash)
        && seal_decision_receipt(fields, prev_receipt_hash) == receipt_hash
}

pub const DECISION_CHAIN_GENESIS: &str = GENESIS_HASH;
