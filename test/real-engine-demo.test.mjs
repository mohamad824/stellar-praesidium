// Real-engine browser demo (28 Dec 2026): the guided demo, Protect
// form and activity rows run the production PraesidiumClient in
// the browser. These tests lock that in: decisions change with
// channel order, UNKNOWN fails closed, the receipt chain verifies
// and a tampered copy is rejected, the browser import graph is
// pure, and no separate simulation classifier remains.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createEngineDemoSession, buildDemoActivity,
  ENGINE_DEMO_LABEL } from '../assets/engine-demo.mjs';
import { DEMO_PAYMENTS } from '../assets/payment-demo.mjs';
import { PraesidiumClient } from '../src/obligation.mjs';
import { FileObligationStore } from '../src/obligation-store.mjs';
import { randomUUID } from '../src/random-id.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('real engine: first channel in ANY order gets the one ALLOW', () => {
  const channels = ['api', 'worker-retry', 'manual-resend'];
  const perms = channels.flatMap(a => channels.filter(b => b !== a)
    .map(b => [a, b, channels.find(c => c !== a && c !== b)]));
  assert.equal(perms.length, 6);
  for (const order of perms) {
    const s = createEngineDemoSession();
    const decisions = order.map(ch => s.attempt(ch).decision);
    assert.deepEqual(decisions, ['ALLOW', 'DUPLICATE', 'DUPLICATE'],
      order.join('>'));
    assert.equal(s.verifyChain().ok, true, order.join('>'));
    assert.equal(s.receipts().length, 3);
  }
});

test('real engine: CONFLICT, UNKNOWN fail-closed, SETTLED, tamper rejected', () => {
  const s = createEngineDemoSession();
  assert.equal(s.attempt('worker-retry').decision, 'ALLOW');
  const conflict = s.attempt('manual-resend', { amount: '500.00' });
  assert.equal(conflict.decision, 'CONFLICT');
  assert.deepEqual(conflict.conflictFields, ['amountStroops']);
  assert.ok(conflict.receipt.receiptHash, 'conflict seals a receipt');
  assert.equal(s.loseResponse().entry.decision, 'UNKNOWN');
  assert.equal(s.attempt('api').decision, 'UNKNOWN',
    'retry during UNKNOWN is held, never blindly allowed');
  assert.equal(s.attempt('api', { amount: '500.00' }).decision,
    'CONFLICT', 'changed terms still conflict during UNKNOWN');
  const settled = s.settleWithSimulatedEvidence();
  assert.equal(settled.status, 'VERIFIED');
  assert.equal(s.state(), 'SETTLED');
  assert.equal(s.attempt('api').decision, 'DUPLICATE',
    'settled obligation never re-allows');
  const v = s.verifyChain();
  assert.equal(v.ok, true);
  assert.ok(v.length >= 7, `chained receipts: ${v.length}`);
  const t = s.tamperCheck();
  assert.equal(t.genuine.ok, true);
  assert.equal(t.tampered.ok, false, 'tampered copy rejected');
  assert.match(t.tampered.detail, /hash mismatch/);
  assert.match(ENGINE_DEMO_LABEL, /REAL ENGINE/);
  assert.match(ENGINE_DEMO_LABEL, /no money moves/);
});

test('real engine: settle/lose before any claim fail closed', () => {
  const s = createEngineDemoSession();
  assert.equal(s.loseResponse().ok, false);
  assert.equal(s.settleWithSimulatedEvidence().status, 'UNVERIFIED');
  assert.equal(s.attempt('api').decision, 'ALLOW');
  assert.equal(s.settleWithSimulatedEvidence().status, 'UNVERIFIED',
    'evidence cannot settle a merely-claimed obligation');
  assert.equal(s.state(), 'CLAIMED');
});

test('evaluateAttempt: file store conflict receipt survives restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'praesidium-eval-'));
  try {
    const file = join(dir, 'obligations.json');
    const base = { tenantId: 'marketplace', applicationId: 'payouts',
      businessReference: 'seller-1048-june',
      payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
      asset: 'XLM', amount: '250' };
    const c1 = new PraesidiumClient(
      { store: new FileObligationStore(file) });
    assert.equal(c1.evaluateAttempt(base, { channel: 'api' }).decision,
      'ALLOW');
    assert.equal(c1.evaluateAttempt({ ...base, amount: '500' },
      { channel: 'manual' }).decision, 'CONFLICT');
    const c2 = new PraesidiumClient(
      { store: new FileObligationStore(file) });
    assert.equal(c2.evaluateAttempt(base, { channel: 'worker' }).decision,
      'DUPLICATE', 'claim + conflict chain survive restart');
    assert.equal(c2.store.receipts().length, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('browser graph: engine core pure, Node stores outside it', () => {
  const seen = new Set(); const queue = [];
  for (const page of ['index.html', 'dashboard.html', 'evidence.html',
    'verify.html', 'live.html', 'compare.html', 'start.html',
    'judge.html']) {
    for (const m of read(page).matchAll(/from\s+'(\.[^']+\.mjs)'/g))
      queue.push(m[1].replace(/^\.\//, ''));
  }
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue; seen.add(rel);
    const src = read(rel);
    assert.doesNotMatch(src, /from 'node:/, rel);
    assert.doesNotMatch(src, /@stellar\/stellar-sdk/, rel);
    assert.doesNotMatch(src, /\bBuffer\b/, rel);
    assert.doesNotMatch(src, /\bprocess\./, rel);
    const dir = rel.includes('/')
      ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
    for (const m of src.matchAll(/from\s+'(\.[^']+\.mjs)'/g)) {
      const parts = (dir + m[1]).split('/'); const out = [];
      for (const part of parts) {
        if (part === '..') out.pop();
        else if (part !== '.') out.push(part);
      }
      queue.push(out.join('/'));
    }
  }
  for (const core of ['assets/engine-demo.mjs', 'src/obligation.mjs',
    'src/obligation-store-core.mjs', 'src/cross-channel-intent.mjs',
    'src/chain.mjs', 'src/validate.mjs', 'src/capability.mjs',
    'src/sha256.mjs', 'src/random-id.mjs', 'src/horizon-fetch.mjs',
    'src/engines/settlement.mjs'])
    assert.ok(seen.has(core), `browser graph covers ${core}`);
  for (const nodeOnly of ['src/file-intent-store.mjs',
    'src/obligation-store.mjs', 'src/signed-receipt.mjs',
    'src/horizon.mjs'])
    assert.ok(!seen.has(nodeOnly), `${nodeOnly} stays out of browser`);
});

test('no simulation classifier remains in product surfaces', () => {
  const needle = 'classify' + 'DemoPayment';
  const files = ['dashboard.html', 'index.html', 'judge.html'];
  for (const dir of ['assets', 'src'])
    for (const f of readdirSync(new URL('../' + dir, import.meta.url)))
      if (f.endsWith('.mjs')) files.push(`${dir}/${f}`);
  for (const f of files)
    assert.ok(!read(f).includes(needle), `${f} still has ${needle}`);
  const dash = read('dashboard.html');
  assert.ok(dash.includes('data-engine-attempt="api"'));
  assert.ok(dash.includes('data-engine-attempt="worker-retry"'));
  assert.ok(dash.includes('data-engine-attempt="manual-resend"'));
  assert.ok(dash.includes('REAL ENGINE · SIMULATION payment — no money moves'));
  assert.ok(dash.includes('attemptForm(pending)'),
    'Protect form presents to the engine session');
});

test('activity rows are engine-generated and reproducible', () => {
  assert.deepEqual(buildDemoActivity(), DEMO_PAYMENTS);
  assert.deepEqual(DEMO_PAYMENTS.map(p => p.status),
    ['verified', 'ready', 'blocked', 'unknown', 'attention', 'verified']);
  assert.ok(DEMO_PAYMENTS.every(p => p.environment === 'SIMULATION'
    && /^receipt:[0-9a-f]{12}$/.test(p.evidence)),
    'every row carries its engine receipt, labelled simulation');
});

test('randomUUID: WebCrypto shape, unique, v4 fallback format', () => {
  const a = randomUUID(), b = randomUUID();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});

test('public Node API names unchanged after the split', async () => {
  const api = await import('../src/index.mjs');
  for (const name of ['PraesidiumClient', 'MemoryObligationStore',
    'FileObligationStore', 'PostgresObligationStore',
    'FileIntentStore', 'MemoryIntentStore', 'CrossChannelIntentGuard',
    'verifyDecisionChain', 'canonicalPaymentIntent'])
    assert.equal(typeof api[name], 'function', name);
});
