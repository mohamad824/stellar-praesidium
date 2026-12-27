import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runProof } from '../scripts/proof.mjs';
test('canonical proof: all checks pass, labelled simulation', async () => {
  const r = await runProof();
  assert.equal(r.pass, true);
  assert.match(r.label, /LOCAL SIMULATION/);
  assert.match(r.validation, /independent: false/);
});
test('proof matrix + scorecard + clean-room exist with honest zeros', () => {
  const m = readFileSync(new URL('../docs/PROOF-MATRIX.md', import.meta.url),'utf8');
  assert.match(m,/Duplicate prevention/); assert.match(m,/Limitation/);
  const s = readFileSync(new URL('../docs/MARKET-FIT-VERDICT.md', import.meta.url),'utf8');
  assert.match(s,/pilot 0/i); assert.match(s,/NOT VALIDATED/);
  const iv = readFileSync(new URL('../independent-validation/README.md', import.meta.url),'utf8');
  assert.match(iv,/does not mean independently validated/);
});
