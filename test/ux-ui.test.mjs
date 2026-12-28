import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEMO_PAYMENTS, STATUS_META, summarize, validatePaymentInput,
  filterPayments, createEngineDemoSession,
} from '../assets/payment-demo.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const dashboard = read('dashboard.html');
const css = read('assets/praesidium.css');
const index = read('index.html');
const start = read('start.html');

test('ux-ui: form validation + real-engine decisions (no demo classifier)', () => {
  const good = { recipient: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H', asset: 'USDC', amount: '10.5', reference: 'r-1', memo: '' };
  assert.equal(validatePaymentInput(good).ok, true);
  assert.ok(validatePaymentInput({ ...good, recipient: 'nope' }).errors.recipient);
  assert.ok(validatePaymentInput({ ...good, amount: '0' }).errors.amount);
  assert.ok(validatePaymentInput({ ...good, amount: '1.12345678' }).errors.amount);
  assert.ok(validatePaymentInput({ ...good, reference: '' }).errors.reference);
  assert.ok(validatePaymentInput({ ...good, memo: 'x'.repeat(29) }).errors.memo);
  // Decisions come from the production engine, not a demo policy:
  // first presentation ALLOWs (any valid amount — the engine has
  // no large-amount demo rule), the identical retry DUPLICATEs,
  // changed terms CONFLICT, malformed input HOLDs.
  const session = createEngineDemoSession();
  assert.equal(session.attemptForm(good).decision, 'ALLOW');
  assert.equal(session.attemptForm(good).decision, 'DUPLICATE',
    'duplicate reference blocked before signing');
  assert.equal(session.attemptForm({ ...good, amount: '5000' }).decision,
    'CONFLICT', 'same reference, changed amount');
  assert.equal(session.attemptForm({ ...good, reference: 'r-2',
    amount: '5000' }).decision, 'ALLOW', 'no invented amount policy');
  assert.equal(session.attemptForm({ ...good, reference: 'r-3',
    recipient: 'bad' }).decision, 'HOLD');
});

test('ux-ui: summary and filtering computed from labelled demo data', () => {
  const s = summarize(DEMO_PAYMENTS);
  assert.equal(s.total, DEMO_PAYMENTS.length);
  assert.equal(s.ready + s.attention + s.blocked + s.unknown + s.verified + s.unverified, s.total);
  assert.ok(filterPayments(DEMO_PAYMENTS, { status: 'blocked' }).every((p) => p.status === 'blocked'));
  assert.equal(filterPayments(DEMO_PAYMENTS, { query: 'seller-1042' }).length, 1);
  const byAmount = filterPayments(DEMO_PAYMENTS, { sort: 'amount-desc' });
  assert.ok(Number(byAmount[0].amount) >= Number(byAmount.at(-1).amount));
  for (const meta of Object.values(STATUS_META)) {
    assert.ok(meta.label && meta.tone && meta.explain, 'every status: label + tone + explanation');
  }
});

test('ux-ui: dashboard IA, status system, honest environment labels', () => {
  // Final refinement 26 Dec 2026: primary nav Overview/Protect/Recover/Verify;
  // Integrations/Security/Documentation/Settings moved to Advanced details.
  for (const nav of ['Overview', 'Protect', 'Recover', 'Verify'])
    assert.ok(dashboard.includes(`>${nav}<`), `nav missing ${nav}`);
  for (const gone of ['>Integrations<', '>Settings<'])
    assert.ok(!dashboard.includes(gone), `${gone} removed from dashboard nav`);
  // Three pillars (26 Dec 2026 simplification): validation lives inside Protect.
  for (const stage of ['Protect Payments', 'Recover Payments', 'Verify Settlement'])
    assert.ok(dashboard.includes(stage), `pillar missing ${stage}`);
  for (const label of ['SIMULATION', 'REAL TESTNET', 'never holds keys',
    'Never blindly resend', 'Pilot 0'])
    assert.ok(dashboard.includes(label), `dashboard missing honest label: ${label}`);
  assert.ok(!/enter your secret|paste your secret|seed phrase/i.test(dashboard),
    'dashboard must never ask for a secret');
  assert.ok(dashboard.includes('aria-live="polite"') && dashboard.includes('role="alert"'));
  assert.ok(dashboard.includes('<dialog') && dashboard.includes('Skip to main content'));
});

test('ux-ui: design system tokens, themes, responsive, reduced motion', () => {
  for (const token of ['--bg:', '--surface:', '--fg:', '--acc:', '--warn:', '--bad:', '--radius:'])
    assert.ok(css.includes(token), `token missing ${token}`);
  assert.ok(css.includes('[data-theme="dark"]'), 'dark is opt-in');
  assert.ok(!css.includes('[data-theme="light"]'), 'light is the default, not an override');
  assert.match(css, /:root\{[^}]*--bg:#f6f8fc/, 'light tokens are primary');
  assert.ok(css.includes('@media(max-width:520px)') && css.includes('@media(max-width:860px)'));
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(css.includes(':focus-visible'), 'visible keyboard focus');
  for (const page of [index, start])
    assert.ok(page.includes('assets/praesidium.css') && page.includes('class="topnav"'),
      'every main page uses the shared design system and nav');
  assert.ok(dashboard.includes('assets/praesidium.css') && dashboard.includes('class="sidebar"'),
    'dashboard uses shared design system + enterprise sidebar');
  // Technical UI/UX pass 28 Dec 2026.
  assert.ok(css.includes('color-scheme:light') && css.includes('scroll-margin-top'),
    'theme-aware controls + anchor offset under sticky nav');
  assert.ok(css.includes('.primary-actions a') && css.includes('forced-colors'),
    'touch-target primary actions + forced-colors support');
  assert.ok(dashboard.includes('role="progressbar"')
    && dashboard.includes("setAttribute('aria-valuenow'"),
    'guided demo progress is announced, not aria-hidden');
  assert.ok(!dashboard.includes("$('kpis')"),
    'no dead KPI write (it threw and killed dashboard interactions)');
  assert.ok(!index.includes('onclick='), 'homepage uses semantic links');
  for (const name of ['judge.html', 'evidence.html', 'verify.html', 'live.html']) {
    const page = read(name);
    assert.ok(page.includes('class="skip"') && page.includes('id="main"'),
      name + ' skip link');
    assert.ok(page.includes('rel="icon"'), name + ' favicon (no 404)');
    assert.ok(page.includes('clamp(28px,6vw,40px)') || page.includes('assets/praesidium.css'), name + ' fluid h1 (inline or shared design system)');
  }
});
