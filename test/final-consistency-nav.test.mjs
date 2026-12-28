import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Strategic simplification 27 Dec 2026: primary nav is the three pillars only.
const pages = ['index.html','start.html','compare.html','evidence.html','judge.html','live.html','verify.html']; // dashboard: enterprise sidebar (28 Dec brief), tested separately
test('every HTML page: primary nav Protect/Recover/Evidence only, rest under More', () => {
  for (const f of pages) {
    const s = readFileSync(f, 'utf8');
    const m = s.match(/<nav aria-label="Primary"[^>]*>([\s\S]*?)<\/nav>/);
    assert.ok(m, `${f} has primary nav`);
    const primary = m[1].split('<details')[0];
    for (const x of ['>Protect<','>Recover<','>Evidence<'])
      assert.ok(primary.includes(x), `${f} primary ${x}`);
    for (const x of ['>Overview<','>Guided Demo<','>Verify<','>Payments<','>Integrations<','>Settings<','>Documentation<'])
      assert.ok(!primary.includes(x), `${f} primary must not contain ${x}`);
    assert.match(m[1], />More</, `${f} secondary under More`);
  }
});
test('judge/evidence/live: VALIDATE is inside Protect, not a pillar', () => {
  // 28 Dec 2026: three pillars identical everywhere; validity check
  // is the first part of PROTECT, never a separate stage.
  const j = readFileSync('judge.html','utf8');
  assert.ok(j.includes('PROTECT → RECOVER → VERIFY') && !j.includes('VALIDATE → PROTECT'));
  assert.ok(j.includes('checking a payment is valid is the first part of PROTECT'));
  for (const f of ['evidence.html','live.html']) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!s.includes('Four stages') && !s.includes('four stages'), f);
    assert.match(s, /PROTECT/, f);
  }
  assert.match(readFileSync('judge.html','utf8'), /Three pillars/);
});
test('dashboard: guided demo immediately discoverable', () => {
  const d = readFileSync('dashboard.html','utf8');
  assert.match(d, /Start the guided demo/);
  assert.ok(d.indexOf('Start the guided demo') < d.indexOf('id="guided-demo"'), 'CTA in overview, before demo');
});
test('historical engine names out of SECURITY, labelled in CLAIMS', () => {
  // 28 Dec 2026 (Zul): history/internal terms leave the main judge
  // presentation; SECURITY names no historical engines at all.
  assert.doesNotMatch(readFileSync('SECURITY.md','utf8'), /GateCheck|SettleBack|historical engine/);
  assert.match(readFileSync('CLAIMS.md','utf8'), /historical engine names, not separate active/);
});
