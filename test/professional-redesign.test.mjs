import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('redesign: concise hero, one primary CTA, three benefit cards', () => {
  const html = read('index.html');
  assert.match(html, /<h1>Protect Every Stellar Payout\.<\/h1>/);
  assert.match(html, /Prevent duplicate execution of the same obligation through the gate, handle uncertain outcomes safely, and verify settlement with Stellar ledger evidence\./);
  assert.ok(html.indexOf('Explore guided demo') < html.indexOf('How It Works'));
  for (const b of ['Prevent duplicate execution.', 'Recover uncertain payment outcomes.', 'Verify actual settlement.'])
    assert.ok(html.includes(b), b);
  assert.ok(!html.includes('radial-gradient(2px'), 'no starfield decoration');
});

test('redesign: evidence page has own identity, separated environments, labelled statuses', () => {
  const html = read('evidence.html');
  assert.match(html, /<h1>Payment Evidence<\/h1>/);
  assert.ok(html.includes('assets/praesidium.css'), 'shared design system');
  assert.match(html, /href="evidence\.html" aria-current="page">Settlement evidence</);
  assert.ok(html.includes('REAL TESTNET') && html.includes('DEMO SIMULATION'));
  assert.ok(html.indexOf('REAL TESTNET') !== html.indexOf('DEMO SIMULATION'));
  for (const s of ['SETTLED', 'UNKNOWN', 'CONFLICT', 'DUPLICATE', 'UNVERIFIED'])
    assert.ok(html.includes('>' + s + '<'), s + ' labelled in text, not colour alone');
});

test('redesign: shared theme toggle on design-system pages, preference only', () => {
  for (const p of ['index.html', 'evidence.html', 'start.html', 'compare.html',
                   'judge.html', 'live.html', 'verify.html']) {
    const html = read(p);
    assert.ok(html.includes('data-theme-toggle'), p + ' theme toggle');
    assert.ok(html.includes('assets/theme.mjs'), p + ' shared theme script');
  }
  const theme = read('assets/theme.mjs');
  assert.match(theme, /praesidium-theme/);
  assert.doesNotMatch(theme, /api[_-]?key|secret|token/i);
  const css = read('assets/praesidium.css');
  assert.match(css, /aria-current="page"/);
  assert.match(css, /\.benefits\{/);
  assert.match(css, /prefers-reduced-motion/);
});

test('redesign: light theme is primary on every page, dashboard uses new UI', () => {
  const theme = read('assets/theme.mjs');
  assert.match(theme, /stored === 'dark'/, 'dark only when explicitly stored');
  assert.doesNotMatch(theme, /stored === 'light'/);
  const css = read('assets/praesidium.css');
  assert.match(css, /LIGHT theme is the/);
  for (const p of ['index.html','dashboard.html','evidence.html','start.html',
                   'compare.html','judge.html','live.html','verify.html']) {
    const html = read(p);
    assert.ok(html.includes('assets/praesidium.css'), p + ' shared design system');
    assert.ok(html.includes('content="#f6f8fc"'), p + ' light theme-color');
    assert.doesNotMatch(html, /color-scheme:dark|--bg:#0/, p + ' no inline dark theme');
  }
  const dash = read('dashboard.html');
  assert.ok(dash.includes('class="benefits tier1"'), 'dashboard benefit cards');
  for (const b of ['Prevent duplicate execution.','Recover uncertain payment outcomes.',
                   'Verify actual settlement.']) assert.ok(dash.includes(b), b);
  assert.match(dash, /praesidium-theme'\) !== 'dark'/, 'dashboard light by default');
});
