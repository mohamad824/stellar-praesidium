import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Master Top5 brief 28 Dec 2026: primary nav is the triad
// Protect/Recover/Verify only; Settlement evidence lives under More.
const pages = ['index.html','start.html','compare.html','evidence.html','judge.html','live.html','verify.html']; // dashboard: enterprise sidebar (28 Dec brief), tested separately
test('every HTML page: primary nav Protect/Recover/Verify only, rest under More', () => {
  for (const f of pages) {
    const s = readFileSync(f, 'utf8');
    const m = s.match(/<nav aria-label="Primary"[^>]*>([\s\S]*?)<\/nav>/);
    assert.ok(m, `${f} has primary nav`);
    const primary = m[1].split('<details')[0];
    for (const x of ['href="dashboard.html#protect">Protect<',
                     'href="dashboard.html#recovery">Recover<',
                     'href="dashboard.html#verify">Verify<'])
      assert.ok(primary.includes(x), `${f} primary ${x}`);
    assert.ok(primary.indexOf('>Protect<') < primary.indexOf('>Recover<')
      && primary.indexOf('>Recover<') < primary.indexOf('>Verify<'),
      `${f} primary triad order Protect/Recover/Verify`);
    for (const x of ['>Overview<','>Guided Demo<','>Evidence<',
                     '>Settlement evidence<','>Plain-language guide<',
                     '>Payments<','>Integrations<','>Settings<',
                     '>Documentation<'])
      assert.ok(!primary.includes(x), `${f} primary must not contain ${x}`);
    assert.match(m[1], />More</, `${f} secondary under More`);
    const more = m[1].split('<details')[1] ?? '';
    assert.ok(more.includes('href="evidence.html"')
      && more.includes('>Settlement evidence<'),
      `${f} Settlement evidence under More`);
  }
  // The evidence page marks its own More entry current.
  assert.match(readFileSync('evidence.html', 'utf8'),
    /href="evidence\.html" aria-current="page">Settlement evidence</);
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
