import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_PAYMENTS, summarize } from '../assets/payment-demo.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('enterprise dashboard: sidebar, topbar tabs, Tier 1 dominant, Tier 2 secondary', () => {
  const d = read('dashboard.html');
  assert.ok(d.includes('class="sidebar"') && d.includes('class="topbar"') && d.includes('class="tabs"'));
  assert.ok(d.includes('Tier 1 — Core Payment Assurance') && d.includes('Primary features'));
  assert.ok(d.includes('Tier 2 — Operational Support') && d.includes('Secondary features'));
  assert.ok(d.indexOf('Tier 1') < d.indexOf('Tier 2'), 'Tier 1 first');
  for (const x of ['Prevent duplicate execution.','Recover uncertain payment outcomes.','Verify actual settlement.'])
    assert.ok(d.includes(x), x);
  // every sidebar link targets a section/page that exists
  for (const id of ['overview','protect','recovery','verify','batch','payment-evidence','integrations','settings'])
    assert.ok(d.includes(`id="${id}"`), id + ' section exists');
  assert.ok(d.includes('evidence.html') && d.includes('start.html'));
});

test('enterprise dashboard: ops numbers computed from labelled demo data, no fake analytics', () => {
  const d = read('dashboard.html');
  assert.ok(d.includes('SIMULATION — DEMO DATASET'));
  assert.ok(d.includes('summarize(DEMO_PAYMENTS)'), 'counts computed, not hardcoded');
  assert.ok(d.includes('No production analytics exist yet'));
  const s = summarize(DEMO_PAYMENTS);
  assert.equal(s.total, DEMO_PAYMENTS.length);
  assert.ok(DEMO_PAYMENTS.every(p => p.channel), 'activity channel present');
  for (const col of ['Payment ID','Channel','Last updated']) assert.ok(d.includes(col), col);
  const css = read('assets/praesidium.css');
  assert.match(css, /\.sidebar\{/); assert.match(css, /LIGHT theme is the/);
});
