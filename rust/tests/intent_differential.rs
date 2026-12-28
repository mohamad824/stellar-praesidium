//! Rust–JavaScript differential fixtures: consumes the SAME
//! `test-vectors/intent-differential.json` as the JS suite
//! (`test/intent-differential.test.mjs`). The kernel has zero
//! mandatory dependencies, so this test carries a minimal JSON
//! parser (objects/arrays/strings/ints/bools/null — all the fixture
//! uses) instead of pulling serde into the crate for a test.

use praesidium_kernel::assurance::Json;
use praesidium_kernel::intent::{
    assess_recovery, canonical_payment_intent, decide_intent, seal_decision_receipt,
    verify_decision_receipt, DecisionReceiptFields, ExistingIntent, IntentInput, RecoveryEvidence,
};
use std::collections::BTreeMap;

// Runtime read (not include_str!) so crate-only copies such as
// cargo-mutants still compile; same pattern as parity_vectors.rs.
fn fixture_text() -> String {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../test-vectors/intent-differential.json"
    );
    std::fs::read_to_string(path).expect("intent differential fixture")
}

struct Parser<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Parser<'a> {
    fn ws(&mut self) {
        while self.pos < self.bytes.len() && self.bytes[self.pos].is_ascii_whitespace() {
            self.pos += 1;
        }
    }
    fn peek(&mut self) -> u8 {
        self.ws();
        self.bytes[self.pos]
    }
    fn expect(&mut self, b: u8) {
        assert_eq!(self.peek(), b, "fixture parse at {}", self.pos);
        self.pos += 1;
    }
    fn value(&mut self) -> Json {
        match self.peek() {
            b'{' => {
                self.pos += 1;
                let mut map = BTreeMap::new();
                if self.peek() == b'}' {
                    self.pos += 1;
                    return Json::Obj(map);
                }
                loop {
                    let key = match self.value() {
                        Json::Str(s) => s,
                        other => panic!("object key must be string: {other:?}"),
                    };
                    self.expect(b':');
                    let val = self.value();
                    map.insert(key, val);
                    match self.peek() {
                        b',' => self.pos += 1,
                        b'}' => {
                            self.pos += 1;
                            return Json::Obj(map);
                        }
                        c => panic!("expected , or }} got {}", c as char),
                    }
                }
            }
            b'[' => {
                self.pos += 1;
                let mut arr = Vec::new();
                if self.peek() == b']' {
                    self.pos += 1;
                    return Json::Arr(arr);
                }
                loop {
                    arr.push(self.value());
                    match self.peek() {
                        b',' => self.pos += 1,
                        b']' => {
                            self.pos += 1;
                            return Json::Arr(arr);
                        }
                        c => panic!("expected , or ] got {}", c as char),
                    }
                }
            }
            b'"' => {
                self.pos += 1;
                let mut s = String::new();
                loop {
                    let b = self.bytes[self.pos];
                    self.pos += 1;
                    match b {
                        b'"' => return Json::Str(s),
                        b'\\' => {
                            let e = self.bytes[self.pos];
                            self.pos += 1;
                            match e {
                                b'n' => s.push('\n'),
                                b't' => s.push('\t'),
                                b'r' => s.push('\r'),
                                b'"' => s.push('"'),
                                b'\\' => s.push('\\'),
                                b'/' => s.push('/'),
                                other => panic!("unsupported escape {}", other as char),
                            }
                        }
                        _ => {
                            // Fixture is ASCII; collect the full UTF-8
                            // sequence for safety.
                            let start = self.pos - 1;
                            let len = if b < 0x80 {
                                1
                            } else if b >= 0xF0 {
                                4
                            } else if b >= 0xE0 {
                                3
                            } else {
                                2
                            };
                            let end = start + len;
                            s.push_str(std::str::from_utf8(&self.bytes[start..end]).unwrap());
                            self.pos = end;
                        }
                    }
                }
            }
            b't' => {
                assert!(self.bytes[self.pos..].starts_with(b"true"));
                self.pos += 4;
                Json::Bool(true)
            }
            b'f' => {
                assert!(self.bytes[self.pos..].starts_with(b"false"));
                self.pos += 5;
                Json::Bool(false)
            }
            b'n' => {
                assert!(self.bytes[self.pos..].starts_with(b"null"));
                self.pos += 4;
                Json::Null
            }
            _ => {
                let start = self.pos;
                if self.bytes[self.pos] == b'-' {
                    self.pos += 1;
                }
                while self.pos < self.bytes.len() && self.bytes[self.pos].is_ascii_digit() {
                    self.pos += 1;
                }
                let text = std::str::from_utf8(&self.bytes[start..self.pos]).unwrap();
                Json::Int(text.parse().unwrap_or_else(|_| panic!("bad int {text}")))
            }
        }
    }
}

fn fixture() -> Json {
    let text = fixture_text();
    Parser {
        bytes: text.as_bytes(),
        pos: 0,
    }
    .value()
}

fn get<'a>(v: &'a Json, key: &str) -> Option<&'a Json> {
    match v {
        Json::Obj(map) => map.get(key),
        _ => None,
    }
}
fn as_str(v: Option<&Json>) -> Option<&str> {
    match v {
        Some(Json::Str(s)) => Some(s),
        _ => None,
    }
}
fn as_bool(v: Option<&Json>) -> Option<bool> {
    match v {
        Some(Json::Bool(b)) => Some(*b),
        _ => None,
    }
}
fn as_int(v: Option<&Json>) -> Option<i64> {
    match v {
        Some(Json::Int(i)) => Some(*i),
        _ => None,
    }
}
fn as_arr(v: Option<&Json>) -> &[Json] {
    match v {
        Some(Json::Arr(a)) => a,
        _ => &[],
    }
}

fn input_from(base: &Json, mutate: &Json) -> IntentInput {
    let field = |key: &str| -> String {
        as_str(get(mutate, key))
            .or_else(|| as_str(get(base, key)))
            .unwrap_or_default()
            .to_string()
    };
    IntentInput {
        tenant_id: field("tenantId"),
        obligation_id: field("obligationId"),
        sender: field("sender"),
        destination: field("destination"),
        asset: field("asset"),
        amount: field("amount"),
        network: Some(field("network")),
        memo: Some(field("memo")),
        memo_type: as_str(get(mutate, "memoType"))
            .or_else(|| as_str(get(base, "memoType")))
            .map(str::to_string),
    }
}

#[test]
fn differential_canonical_identity_matches_js_fixtures() {
    let fx = fixture();
    let base = get(&fx, "base").expect("base");
    let cases = as_arr(get(&fx, "canonical"));
    assert!(cases.len() >= 15, "fixture shrank unexpectedly");
    for case in cases {
        let name = as_str(get(case, "name")).unwrap_or("?");
        let mutate = get(case, "mutate").expect("mutate");
        let expect = get(case, "expect").expect("expect");
        let result = canonical_payment_intent(&input_from(base, mutate));
        assert_eq!(
            result.is_ok(),
            as_bool(get(expect, "ok")).unwrap(),
            "{name}"
        );
        if let Ok((canonical, intent_id, payload_hash)) = result {
            if let Some(want) = as_str(get(expect, "intentId")) {
                assert_eq!(intent_id, want, "{name}: intentId diverged from JS");
            }
            if let Some(want) = as_str(get(expect, "canonicalPayloadHash")) {
                assert_eq!(
                    payload_hash, want,
                    "{name}: canonicalPayloadHash diverged from JS"
                );
            }
            if let Some(want) = as_str(get(expect, "amountStroops")) {
                assert_eq!(canonical.amount_stroops.to_string(), want, "{name}");
            }
            if let Some(want) = as_str(get(expect, "asset")) {
                assert_eq!(canonical.asset, want, "{name}");
            }
        }
    }
}

#[test]
fn differential_decisions_and_recovery_match_js_fixtures() {
    let fx = fixture();
    let base = get(&fx, "base").expect("base");
    let empty = Json::Obj(BTreeMap::new());
    let (base_canonical, _, _) =
        canonical_payment_intent(&input_from(base, &empty)).expect("base canonicalizes");

    for case in as_arr(get(&fx, "decisions")) {
        let name = as_str(get(case, "name")).unwrap_or("?");
        let mutate = get(case, "mutate").expect("mutate");
        let expect = get(case, "expect").expect("expect");
        let (canon, _, _) =
            canonical_payment_intent(&input_from(base, mutate)).expect("decision input ok");
        let existing = as_str(get(case, "existingState")).map(|state| ExistingIntent {
            canonical: base_canonical.clone(),
            state: state.to_string(),
            generation: 1,
        });
        let r = decide_intent(existing.as_ref(), &canon);
        assert_eq!(
            r.decision,
            as_str(get(expect, "decision")).unwrap(),
            "{name}"
        );
        assert_eq!(
            r.reason_code,
            as_str(get(expect, "reasonCode")).unwrap(),
            "{name}"
        );
        let want_fields: Vec<&str> = as_arr(get(expect, "conflictFields"))
            .iter()
            .filter_map(|v| as_str(Some(v)))
            .collect();
        assert_eq!(r.conflict_fields, want_fields, "{name}");
    }

    for case in as_arr(get(&fx, "recovery")) {
        let name = as_str(get(case, "name")).unwrap_or("?");
        let ev = get(case, "evidence").expect("evidence");
        let expect = get(case, "expect").expect("expect");
        let evidence = RecoveryEvidence {
            found: as_bool(get(ev, "found")),
            complete: as_bool(get(ev, "complete")).unwrap_or(false),
            operation_matches: as_bool(get(ev, "operationMatches")).unwrap_or(false),
            successful: as_bool(get(ev, "successful")),
            hash: as_str(get(ev, "hash")).map(str::to_string),
            ledger: as_int(get(ev, "ledger")),
            contradictory: as_bool(get(ev, "contradictory")).unwrap_or(false),
            sources_agree: as_bool(get(ev, "sourcesAgree")),
            complete_scan: as_bool(get(ev, "completeScan")).unwrap_or(false),
            checks: as_int(get(ev, "checks")),
            valid_before_ledger: as_int(get(ev, "validBeforeLedger")),
            scanned_through_ledger: as_int(get(ev, "scannedThroughLedger")),
            observed_at_ms: as_int(get(ev, "observedAtMs")),
        };
        let (outcome, reason) =
            assess_recovery(as_bool(get(case, "hasRecord")).unwrap_or(true), &evidence);
        assert_eq!(outcome, as_str(get(expect, "outcome")).unwrap(), "{name}");
        assert_eq!(reason, as_str(get(expect, "reasonCode")).unwrap(), "{name}");
    }
}

#[test]
fn differential_receipt_hash_matches_js_fixture() {
    let fx = fixture();
    let receipt = get(&fx, "receipt").expect("receipt");
    let f = get(receipt, "fields").expect("fields");
    let fields = DecisionReceiptFields {
        seq: as_int(get(f, "seq")).unwrap(),
        intent_id: as_str(get(f, "intentId")).map(str::to_string),
        canonical_payload_hash: as_str(get(f, "canonicalPayloadHash")).map(str::to_string),
        decision: as_str(get(f, "decision")).unwrap().to_string(),
        reason_code: as_str(get(f, "reasonCode")).unwrap().to_string(),
        channel: as_str(get(f, "channel")).map(str::to_string),
        conflict_fields: vec![],
        evidence_refs: vec![],
        ledger_ref: None,
        timestamp_ms: as_int(get(f, "timestampMs")).unwrap(),
    };
    let prev = as_str(get(receipt, "prevReceiptHash")).unwrap();
    let want = as_str(get(receipt, "expectReceiptHash")).unwrap();
    assert_eq!(
        seal_decision_receipt(&fields, prev),
        want,
        "receipt hash diverged from JS"
    );
    assert!(verify_decision_receipt(&fields, prev, want));
    let mut tampered = fields.clone();
    tampered.decision = "DUPLICATE".into();
    assert!(
        !verify_decision_receipt(&tampered, prev, want),
        "tampered receipt decision must be rejected"
    );
}
