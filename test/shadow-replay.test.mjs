// Shadow replay promoted to core (28 Dec 2026): local-only replay
// of operator-supplied attempts through the production guard.
// Honesty locked: not a pilot, pilot 0, blocked exposure not savings,
// rows never uploaded/stored, secret keys refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseShadowReplayCsv, runShadowReplay,
  verifyShadowReplayReport, formatShadowReplayMarkdown,
  SHADOW_REPLAY_LABEL } from '../src/shadow-replay.mjs';
import * as api from '../src/index.mjs';

const sample = readFileSync(new URL(
  '../docs/examples/pilot-dataset-sample.csv', import.meta.url), 'utf8');
const dash = readFileSync(new URL('../dashboard.html', import.meta.url),
  'utf8');

test('shadow replay is public core API, internal module deleted', () => {
  for (const n of ['parseShadowReplayCsv', 'runShadowReplay',
    'verifyShadowReplayReport', 'formatShadowReplayMarkdown',
    'SHADOW_REPLAY_LABEL']) assert.ok(n in api, n);
  assert.throws(() => readFileSync(new URL(
    '../src/internal/pilot-dataset.mjs', import.meta.url), 'utf8'));
});

test('shadow replay module is browser-safe (no node: imports)', () => {
  const src = readFileSync(new URL('../src/shadow-replay.mjs',
    import.meta.url), 'utf8');
  assert.ok(!src.includes("from 'node:"), 'browser graph stays pure');
  assert.ok(!src.includes('engines/guard'),
    'no Node-only guard import');
});

test('sample replay: before duplicates, after one ALLOW per obligation',
  () => {
    const r = runShadowReplay(parseShadowReplayCsv(sample));
    assert.equal(r.mode, 'shadow-replay-local');
    assert.match(r.dataResidency, /local-only/);
    assert.equal(r.pilot, 0);
    assert.equal(r.before.duplicateExecutions, 2);
    assert.equal(r.after.allowed, 2);
    assert.equal(r.after.conflicts, 1);
    assert.equal(r.after.unknownHeld, 1);
    assert.deepEqual(r.after.decisions.map(d => d.decision),
      ['ALLOW', 'UNKNOWN', 'CONFLICT', 'ALLOW', 'DUPLICATE']);
  });

test('label is honest: not a pilot, exposure is not savings', () => {
  assert.match(SHADOW_REPLAY_LABEL, /not a pilot/);
  assert.match(SHADOW_REPLAY_LABEL, /not realized savings/);
  assert.match(SHADOW_REPLAY_LABEL, /local-only/);
  const md = formatShadowReplayMarkdown(
    runShadowReplay(parseShadowReplayCsv(sample)));
  assert.match(md, /Shadow replay/);
  assert.match(md, /AUTHENTICITY_UNVERIFIED/);
});

test('sealed report verifies; edited number breaks the seal', () => {
  const r = runShadowReplay(parseShadowReplayCsv(sample));
  assert.equal(verifyShadowReplayReport(r).ok, true);
  const tampered = structuredClone(r);
  tampered.after.duplicatesBlocked = 99;
  assert.equal(verifyShadowReplayReport(tampered).ok, false);
});

test('secret keys and unknown columns are refused fail-closed', () => {
  const secret = 'S' + 'A'.repeat(55);
  assert.throws(() => parseShadowReplayCsv(
    `obligation_id,payer,beneficiary,amount\nx,${secret},y,1`),
    /secret key refused/);
  assert.throws(() => parseShadowReplayCsv(
    'obligation_id,secret\nx,y'), /unknown column/);
  assert.throws(() => runShadowReplay([]), /empty/);
});

test('dashboard panel: local-only, no upload/storage of rows', () => {
  for (const s of ['id="shadow-replay"', 'Shadow replay',
    'OPERATOR-SUPPLIED DATA · LOCAL-ONLY', 'not a pilot',
    'id="shadow-csv"', 'id="shadow-file"', 'id="shadow-run"',
    'id="shadow-download-json"', 'id="shadow-clear"',
    "from './src/shadow-replay.mjs'"])
    assert.ok(dash.includes(s), s);
  const handler = dash.slice(dash.indexOf('// Shadow replay:'),
    dash.indexOf('// Operations summary'));
  assert.ok(!handler.includes('fetch('), 'rows never fetched away');
  assert.ok(!handler.includes('localStorage'),
    'rows never stored');
  assert.ok(!handler.includes('sessionStorage'));
});

test('exact stroops: 1-stroop duplicate exposure is exact', () => {
  const row = amount => ({ obligation_id: 'a', channel: 'api',
    payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    beneficiary:
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
    amount, asset: 'XLM', outcome: '' });
  const r = runShadowReplay([row('0.0000001'), row('0.0000001')]);
  assert.equal(r.before.duplicateExecutions, 1);
  assert.equal(r.after.duplicatesBlocked, 1);
  assert.equal(r.after.blockedDuplicateExposure, 0.0000001);
});
