import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_PAYMENTS, summarize } from '../assets/payment-demo.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('simplified dashboard: four-item sidebar, three pillars only (28 Dec simplification)', () => {
  const d = read('dashboard.html');
  assert.ok(d.includes('class="sidebar"') && d.includes('class="topbar"'));
  assert.ok(!d.includes('Tier 2') && !d.includes('Operational Insights')
    && !d.includes('id="settings"') && !d.includes('id="integrations"')
    && !d.includes('class="tabs"'), 'secondary surfaces removed from dashboard');
  const nav = d.match(/<nav aria-label="Primary">([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual([...nav.matchAll(/>([^<]+)<\/a>/g)].map(m => m[1]),
    ['Overview','Protect','Recover','Verify'], 'sidebar is exactly four items');
  for (const x of ['Prevent duplicate execution.','Recover uncertain payment outcomes.','Verify actual settlement.'])
    assert.ok(d.includes(x), x);
  // every sidebar link targets a section/page that exists
  for (const id of ['overview','protect','recovery','verify','guided-demo','payment-evidence'])
    assert.ok(d.includes(`id="${id}"`), id + ' section exists');
  assert.ok(d.includes('evidence.html') && d.includes('start.html'));
  assert.ok(d.includes('Try Payment Protection'), 'one primary CTA');
});

test('simplified dashboard: no ops chart or fake analytics; activity labelled simulation', () => {
  const d = read('dashboard.html');
  assert.ok(!d.includes('id="ops-chart"') && !d.includes('id="ops-grid"')
    && !d.includes('summarize(DEMO_PAYMENTS)'), 'ops summary/chart removed');
  assert.ok(d.includes('Recent payment activity') && d.includes('SIMULATION'));
  const s = summarize(DEMO_PAYMENTS);
  assert.equal(s.total, DEMO_PAYMENTS.length);
  assert.ok(DEMO_PAYMENTS.every(p => p.channel), 'activity channel present');
  for (const col of ['Payment ID','Channel','Last updated']) assert.ok(d.includes(col), col);
  const css = read('assets/praesidium.css');
  assert.match(css, /\.sidebar\{/); assert.match(css, /LIGHT theme is the/);
});

test('dashboard sidebar: hamburger top-left closes/opens, env+theme in sidebar', () => {
  const d = read('dashboard.html');
  const css = read('assets/praesidium.css');
  // three-line hamburger is the first control in the topbar
  const topbar = d.slice(d.indexOf('class="topbar"'), d.indexOf('</header>'));
  assert.ok(topbar.includes('id="sidebar-toggle"') && topbar.includes('aria-controls="sidebar"'));
  assert.ok(topbar.includes('aria-expanded') && (topbar.match(/<span aria-hidden="true"><\/span>/g) || []).length === 3);
  // section tabs, SIMULATION badge and theme toggle moved into the sidebar
  const sidebar = d.slice(d.indexOf('class="sidebar"'), d.indexOf('class="work"'));
  for (const x of ['>Overview<', '>Protect<', '>Recover<', '>Verify<', '>SIMULATION<', 'id="theme"'])
    assert.ok(sidebar.includes(x), x + ' in sidebar');
  for (const x of ['class="tabs"', 'id="theme"'])
    assert.ok(!topbar.includes(x), x + ' not in topbar');
  // toggle behaviour: state, Esc, backdrop, mobile starts closed
  for (const x of ['data-sidebar', "e.key === 'Escape'", 'side-backdrop', 'setSidebar(!mobile())'])
    assert.ok(d.includes(x), x);
  assert.match(css, /\.hamburger\{/);
  assert.match(css, /data-sidebar="closed"/);
  assert.ok(css.includes('.sidebar{position:fixed'), 'mobile drawer');
});
