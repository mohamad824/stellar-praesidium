import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runWhyScenario } from '../scripts/why-praesidium.mjs';

test('why scenario: baseline gap vs praesidium exactly-once', async () => {
  const r = await runWhyScenario();
  assert.deepEqual(r.steps.map(s => s.result), [
    'SECOND_PAYMENT_BUILDABLE', 'RESERVED_ONCE', 'DUPLICATE_BLOCKED',
    'UNKNOWN_HELD', 'SETTLED_EXACTLY_ONCE']);
  assert.match(r.label, /LOCAL SIMULATION/);
  assert.match(r.label, /SDP itself not run/);
  assert.match(r.verdict, /none\s+reserves the payout across channels/);
});

test('compare page answers why with reproducible command', () => {
  const html = readFileSync(new URL('../compare.html', import.meta.url), 'utf8');
  assert.match(html, /already use the Stellar SDK, Horizon, and SDP/);
  assert.match(html, /node scripts\/why-praesidium\.mjs/);
  assert.match(html, /SIMULATION/);
  // Concrete per-tool gap: SDK, Horizon, SDP and wallet each named with
  // the moment they do not solve and the Praesidium fill.
  for (const tool of ['Stellar SDK', 'Horizon', 'SDP', 'Wallet / signer']) {
    assert.match(html, new RegExp(tool.replace('/', '\\/')));
  }
  assert.match(html, /The concrete gap, tool by tool/);
  assert.match(html, /none of them reserves one payout across channels/);
  assert.match(html, /blocked before signing/);
  // Judge page tells the duplicate + UNKNOWN case in plain language,
  // no technical documentation needed.
  const judge = readFileSync(new URL('../judge.html', import.meta.url), 'utf8');
  assert.match(judge, /One seller, one timeout/);
  assert.match(judge, /250 USDC/);
  assert.match(judge, /paid twice/);
  assert.match(judge, /compare\.html#gap/);
});
