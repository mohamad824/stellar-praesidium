import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const dash = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
test('dashboard answers the four operator questions up front', () => {
  for (const q of ['Is this payment safe?','Has it already been paid?','What if the result is uncertain?','Can settlement be verified?'])
    assert.ok(dash.includes(q), q);
  assert.ok(dash.indexOf('Is this payment safe?') < dash.indexOf('id="protect"'));
});
test('four questions keep honest boundaries', () => {
  assert.match(dash, /never blindly resent/);
  assert.match(dash, /never holds keys, never\s+signs, and never submits/);
});
