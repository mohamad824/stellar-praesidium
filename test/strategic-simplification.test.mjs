import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('three primary actions lead every judge surface', () => {
  for (const f of ['index.html', 'judge.html', 'dashboard.html']) {
    const s = read(f);
    for (const a of ['Protect a payout', 'Recover a payment', 'Verify settlement'])
      assert.ok(s.includes(a), `${f} leads with "${a}"`);
    assert.ok(s.includes('Advanced details') || s.includes('>More<') || s.includes('Tier 2'), `${f} keeps optional detail secondary`);
  }
});

test('one workflow, three pillars on the judge page', () => {
  const j = read('judge.html');
  assert.ok(j.includes('PROTECT → RECOVER → VERIFY') && !j.includes('VALIDATE → PROTECT'));
  for (const q of ['valid and safe to process', 'block duplicate',
    'never blindly resend', 'checkable Stellar ledger evidence'])
    assert.ok(j.includes(q), `judge.html defines: ${q}`);
});

test('feature classification authoritative and honest', () => {
  const d = read('docs/INDEX.md');
  for (const c of ['CORE', 'SUPPORTING', 'DEPRECATED/ARCHIVED', 'REDUNDANT'])
    assert.ok(d.includes(c), `classification carries ${c}`);
  assert.match(d, /[Pp]ilot\s+operators 0/);
  assert.ok(d.includes('not network-wide exactly-once'));
  assert.ok(read('docs/INDEX.md').includes('Feature classification'));
  assert.ok(d.includes('archive/REMOVAL-REPORT.md'), 'removal report linked');
  assert.ok(read('README.md').includes('deprecated/archived outside the product'));
  assert.ok(!read('dashboard.html').includes('ROI calculator'));
  assert.ok(read('dashboard.html').includes('Protect → Recover → Evidence'));
});
