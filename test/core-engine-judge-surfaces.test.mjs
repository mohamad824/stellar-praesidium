// 28 Dec 2026 big-improvement package locks:
// A. Judge path (demo:60), compare.html and the homepage flow all
//    decide through the core cross-channel engine — no fixture
//    duplicate flag, no static "Difference proven" script.
// B. Attack-the-gate panel logic (race / stroop / next month /
//    other tenant / cancel-resubmit) on the real engine.
// C. Developer adoption: quickstart example runs, honest npm
//    status, typed core facade.
// D/E. Market-fit honesty (one ROI model, no MRR fantasy,
//    beachhead, build-vs-buy) and INTERFACES framing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runJudgePath } from '../scripts/judge-path.mjs';
import { runAttackTheGate, ENGINE_DEMO_LABEL }
  from '../assets/engine-demo.mjs';
import { PraesidiumClient, verifyEvidencePassport }
  from '../src/index.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url),
  'utf8');
const INPUT = { tenantId: 't1', applicationId: 'payouts',
  businessReference: 'seller-1-june',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '' };

test('A demo:60 stage 2 is cross-channel core engine, 4/4 PASS',
  async () => {
    const r = await runJudgePath();
    assert.equal(r.ok, true);
    assert.equal(r.pass, 4);
    assert.match(r.stages[1].name, /cross-channel/);
    assert.match(r.stages[1].detail,
      /api=ALLOW\(one-claim\) worker-retry=DUPLICATE manual-resend=DUPLICATE/);
    assert.match(r.stages[1].detail,
      /changed-amount=CONFLICT\(amountStroops\) receipt-chain=VERIFIED\(4\)/);
    const src = read('scripts/judge-path.mjs');
    assert.match(src, /PraesidiumClient/);
    assert.match(src, /evaluateAttempt/);
    assert.doesNotMatch(src, /duplicate: \{ seen: true \}/);
  });

test('A compare.html: real engine column, no Difference proven',
  () => {
    const html = read('compare.html');
    assert.doesNotMatch(html, /Difference proven/);
    assert.doesNotMatch(html, /PAY-1042/);
    assert.match(html, /from '\.\/assets\/engine-demo\.mjs'/);
    assert.match(html, /createEngineDemoSession\(\)/);
    assert.match(html, /SDP alone \(illustrated\)/);
    assert.match(html, /SDP \+ Praesidium \(real engine\)/);
    assert.match(html, /attack-the-gate/);
  });

test('A homepage flow uses core engine, not seen:true fixture', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /seen: true/);
  assert.match(html, /from '\.\/assets\/engine-demo\.mjs'/);
  assert.match(html, /REAL ENGINE · SIMULATION payment/);
});

test('B attack the gate: five attacks decided safely', async () => {
  const rows = await runAttackTheGate();
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map(r => [r.id, r.decision, r.pass]), [
    ['race', 'ALLOW ×1', true],
    ['one-stroop', 'CONFLICT', true],
    ['next-month', 'ALLOW', true],
    ['other-tenant', 'ALLOW', true],
    ['cancel-resubmit', 'CONFLICT', true],
  ]);
  for (const r of rows) {
    assert.equal(r.env, ENGINE_DEMO_LABEL);
    assert.ok(r.receiptHash, `${r.id} carries a receipt hash`);
  }
  assert.match(rows[0].detail, /1 ALLOW, 23 DUPLICATE/);
  assert.match(rows[0].detail, /PostgreSQL demo in CI/);
  const dash = read('dashboard.html');
  assert.match(dash, /id="attack-the-gate"/);
  assert.match(dash, /id="attack-run"/);
  assert.match(dash, /runAttackTheGate/);
});

test('B cancelAttempt: holder-only, resubmit CONFLICT, no cancel after submit',
  () => {
    const c = new PraesidiumClient();
    const a = c.evaluateAttempt(INPUT, { channel: 'api' });
    assert.equal(a.decision, 'ALLOW');
    const wrong = c.cancelAttempt(a.intentId,
      { claimId: 'not-the-holder' });
    assert.equal(wrong.ok, false);
    const cancel = c.cancelAttempt(a.intentId,
      { claimId: a.claimId });
    assert.equal(cancel.ok, true);
    assert.equal(cancel.state, 'CANCELLED');
    const again = c.evaluateAttempt(INPUT, { channel: 'api' });
    assert.equal(again.decision, 'CONFLICT');
    assert.equal(again.reasonCode, 'CANCELLED_INTENT_RESUBMITTED');
    const c2 = new PraesidiumClient();
    const b = c2.evaluateAttempt(INPUT, { channel: 'api' });
    c2.recordSubmission(b.intentId, { claimId: b.claimId,
      txHash: 'a1'.repeat(32), uncertain: true });
    assert.equal(c2.cancelAttempt(b.intentId,
      { claimId: b.claimId }).ok, false);
  });

test('passport verifies after a CONFLICT receipt', () => {
  const c = new PraesidiumClient();
  const a = c.evaluateAttempt(INPUT, { channel: 'api' });
  assert.equal(c.evaluateAttempt({ ...INPUT, amount: '500' },
    { channel: 'manual-resend' }).decision, 'CONFLICT');
  c.recordSubmission(a.intentId, { claimId: a.claimId,
    txHash: 'a1'.repeat(32), uncertain: true });
  assert.equal(c.verifySettlement(a.intentId, { found: true,
    complete: true, operationMatches: true, hash: 'a1'.repeat(32),
    ledger: 123, successful: true }).status, 'VERIFIED');
  const passport = c.exportPassport(a.intentId);
  const v = verifyEvidencePassport(passport);
  assert.equal(v.ok, true, v.detail);
  assert.equal(v.settlementAssurance, 'RECEIPT_BOUND');
});

test('C quickstart example runs the golden path', () => {
  const out = execFileSync(process.execPath,
    ['examples/quickstart.mjs'],
    { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  for (const line of ['ALLOW', 'DUPLICATE', 'CONFLICT', 'UNKNOWN',
    'VERIFIED RECEIPT_BOUND', 'integrity VERIFIED'])
    assert.match(out, new RegExp(line), line);
  const src = read('examples/quickstart.mjs');
  assert.match(src, /from 'stellar-praesidium'/);
  assert.match(src, /SIGNER BOUNDARY/);
  assert.match(src, /ALWAYS\s*\n\/\/ await|ALWAYS await/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.example, 'node examples/quickstart.mjs');
});

test('C QUICKSTART honest install: not on npm, git install, example',
  () => {
    const qs = read('QUICKSTART.md');
    assert.match(qs, /not published on npm yet/);
    assert.match(qs, /npm install git\+https:\/\/github\.com\/mohamad824\/stellar-praesidium\.git/);
    assert.match(qs, /npm run example/);
    assert.match(qs, /Always `await` client calls/);
    // The embedded example is the file itself, not a stale copy.
    assert.ok(qs.includes(read('examples/quickstart.mjs').trim()),
      'QUICKSTART embeds examples/quickstart.mjs verbatim');
  });

test('C typed core facade: ObligationInput, Decision, store, client',
  () => {
    const dts = read('types/praesidium.d.ts');
    for (const needle of ['export interface ObligationInput',
      "export type Decision =", "'ALLOW' | 'DUPLICATE' | 'CONFLICT'",
      'export interface ObligationStore',
      'export class PraesidiumClient',
      'evaluateAttempt(input: ObligationInput',
      'cancelAttempt(id: string',
      'MaybePromise<AttemptResult>',
      'export interface AttemptResult',
      'export interface SettlementResult'])
      assert.ok(dts.includes(needle), needle);
    const clientBlock = dts.slice(dts.indexOf('class PraesidiumClient'));
    assert.doesNotMatch(
      clientBlock.slice(0, clientBlock.indexOf('\n}\n')),
      /\[key: string\]: any/);
    const ts = read('ts/example.ts');
    assert.match(ts, /goldenPath/);
    assert.match(ts, /@ts-expect-error/);
  });

test('D market fit: one ROI model, no MRR/Enterprise fantasy', () => {
  const m = read('docs/MARKET-FIT.md');
  assert.doesNotMatch(m, /69,825|MRR \$|\$2,499|\$49,900/);
  assert.match(m, /Zero-benefit case first/);
  assert.ok(m.indexOf('Zero-benefit case first')
    < m.indexOf('Monthly avoided cost'),
    'zero-benefit stated before positive numbers');
  assert.match(m, /only\*\* ROI model/);
  assert.match(m, /Footnote, not evidence/);
  assert.match(m, /not a\n\s+failure rate|not a failure rate/);
  assert.match(m, /### Beachhead/);
  assert.match(m, /GIZ, UNDP, and the World Food Programme/);
  assert.match(m, /shadow-replay follow-up was sent\s+28 Dec 2026 to\s+8 operators/);
  assert.match(m, /Palremit replied 'No' on 28 Dec 2026 at 16:01/);
  assert.doesNotMatch(m, /zero replies|no reply recorded/);
  assert.doesNotMatch(m, /no operator has been contacted/);
  assert.match(m, /### Alternatives and build-vs-buy/);
  assert.match(m, /unique constraint \+ idempotency/);
  assert.match(m, /### Bottom-up sizing/);
  assert.match(m, /small initial\s*\n?\s*market|small, and labelled ASSUMPTION/);
  assert.match(m, /Never Lose Track|pilot 0/);
});

test('D judge guide: APQC footnote, scan not a rate, beachhead', () => {
  const j = read('docs/JUDGE-GUIDE.md');
  assert.match(j, /Footnote only: APQC/);
  assert.match(j, /not a failure rate/);
  assert.match(j, /first design partner/);
  assert.match(j, /Never Lose Track of a Stellar Payout/);
});

test('E INTERFACES framing: three pillars, JS runs Rust referees',
  () => {
    const i = read('docs/INTERFACES.md');
    assert.doesNotMatch(i, /GateCheck \+ SettleBack =/);
    assert.doesNotMatch(i, /Rust kernel as decision authority/);
    assert.doesNotMatch(i, /Rust-first decisions/);
    assert.match(i, /PROTECT → RECOVER → VERIFY/);
    assert.match(i, /JS runs, Rust referees/);
    assert.match(i, /ObligationInput/);
  });

test('wtp-analyze references an existing instrument', () => {
  const s = read('scripts/wtp-analyze.mjs');
  assert.doesNotMatch(s, /WTP-VALIDATION\.md/);
  assert.match(s, /docs\/PILOT-KIT\.md/);
});
