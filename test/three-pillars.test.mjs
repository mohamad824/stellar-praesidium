import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const POSITIONING = 'Payment assurance infrastructure for marketplace payout operators. It prevents duplicate execution of the same payout obligation through its gate, safely recovers uncertain payment outcomes, and provides verifiable settlement evidence on Stellar.';

test('three pillars and canonical positioning on judge surfaces', () => {
  const readme = read('README.md');
  const judge = read('docs/JUDGE-GUIDE.md');
  const index = read('index.html');
  const dash = read('dashboard.html');
  for (const doc of [readme, judge]) {
    assert.ok(doc.includes(POSITIONING), 'canonical positioning');
    assert.match(doc, /PROTECT/); assert.match(doc, /RECOVER/); assert.match(doc, /VERIFY/);
    assert.doesNotMatch(doc, /1\. \*\*VALIDATE\*\*/, 'validate is inside Protect, not a pillar');
  }
  assert.ok(index.includes(POSITIONING));
  assert.match(index, /PROTECT → RECOVER → VERIFY/);
  for (const s of ['Protect Payments', 'Recover Payments', 'Verify Settlement',
    'PROTECTED', 'NEEDS REVIEW', 'RECOVERED', 'VERIFIED', 'FAILED'])
    assert.ok(dash.includes(s), `dashboard: ${s}`);
  assert.doesNotMatch(dash, /<h3>VALIDATE<\/h3>/, 'three pillar cards only; validity check is inside PROTECT');
  assert.ok(dash.includes('Check the payment is valid, then prevent duplicate execution'));
});

test('simplification audit records no-deletion decision and honest limits', () => {
  const audit = read('docs/INDEX.md');
  assert.match(audit, /186 dated\/duplicate reports were removed/);
  assert.match(audit, /Pilot\s+operators 0/);
  assert.match(audit, /not network-wide exactly-once/);
});
