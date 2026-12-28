import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
test('one identity and one-sentence explanation in README',()=>{
  const r=read('README.md');
  assert.ok(r.includes('Stellar Praesidium — Cross-Channel Payment Intent Protection'));
  assert.ok(r.includes('prevents the same business payment from being executed twice through its gate across different channels'));
  assert.ok(r.includes('not a payment processor, wallet, or custodian'));
});
test('README and INDEX state the identical seven-document judge path',()=>{
  const r=read('README.md'); const sec=r.slice(r.indexOf('## One judge reading path'),r.indexOf('Evidence and security documents'));
  assert.equal((sec.match(/^\d+\. /gm)||[]).length,7);
  const idx=read('docs/INDEX.md');
  const l1=idx.slice(idx.indexOf('### One judge reading path'),idx.indexOf('### Technical'));
  const path=['README','JUDGE-GUIDE.md','QUICKSTART.md','DEMO.md','MARKET-FIT.md','PILOT-KIT.md','OPERATOR.md'];
  for(const f of path){ assert.ok(sec.includes(f),`README path ${f}`); assert.ok(l1.includes(f),`INDEX path ${f}`); }
  const order=s=>path.map(f=>s.indexOf(f));
  assert.deepEqual(order(sec),[...order(sec)].sort((a,b)=>a-b),'README path order');
  assert.deepEqual(order(l1),[...order(l1)].sort((a,b)=>a-b),'INDEX path order');
  assert.ok(r.split('\n').length<=190,'README stays scannable');
});
test('INDEX judge/user set is exactly seven documents',()=>{
  const idx=read('docs/INDEX.md');
  const l1=idx.slice(idx.indexOf('### One judge reading path'),idx.indexOf('### Technical'));
  for(const f of ['README.md','JUDGE-GUIDE.md','QUICKSTART.md','DEMO.md','MARKET-FIT.md','PILOT-KIT.md','OPERATOR.md'])
    assert.ok(l1.includes(f),f);
  assert.equal((l1.match(/^\d+\. /gm)||[]).length,7,'seven judge/user documents');
  const tech=idx.slice(idx.indexOf('### Technical'),idx.indexOf('### Evidence'));
  assert.equal((tech.match(/^\d+\. /gm)||[]).length,6,'six technical documents');
  assert.ok(!l1.includes('archive/'),'archive reports not in judge set');
  const s=read('index.html');
  assert.ok(s.includes('handle uncertain outcomes safely'));
  for(const b of ['PROTECT','RECOVER','VERIFY']) assert.ok(s.includes(b));
});
test('README judge order: problem, scenario, benefits, workflow, demo, evidence',()=>{
  const r=read('README.md');
  const order=['## The problem','paying 500 sellers','## The solution','## How it works','## Quick start (5 steps)','## Proof and honest status','## One judge reading path — seven documents'];
  const idx=order.map(s=>r.indexOf(s));
  assert.ok(idx.every(i=>i>=0),order.join(','));
  assert.deepEqual(idx,[...idx].sort((a,b)=>a-b),'README sections in judge priority order');
  assert.ok(r.split('\n').length<=95,'README scannable in 30 seconds');
  const five=r.slice(r.indexOf('## One judge reading path'),r.indexOf('Evidence and security documents'));
  for(const f of ['JUDGE-GUIDE.md','QUICKSTART.md','DEMO.md','MARKET-FIT.md','PILOT-KIT.md','OPERATOR.md'])
    assert.ok(five.includes(f),f);
});
test('judge guide six questions; INDEX archive collapsed behind details',()=>{
  const j=read('docs/JUDGE-GUIDE.md');
  for(const q of ['## What problem does it solve?','## Who needs it?','## How does it work?','## What makes it different? (15 seconds)','## How can I verify the demo?','## What is proven, simulated, and not yet validated?'])
    assert.ok(j.includes(q),q);
  assert.ok(j.split('\n').length<=65,'judge guide readable in 60 seconds');
  const idx=read('docs/INDEX.md');
  assert.ok(!idx.includes('<details>'),'no archive wall in navigation');
  assert.ok(idx.indexOf('### One judge reading path')<idx.indexOf('### Evidence'),'essentials before evidence');
  assert.ok(idx.indexOf('### Evidence')<idx.indexOf('### Archive'),'evidence before archive');
  assert.ok(idx.includes('186 dated/duplicate reports were removed'),'consolidation stated');
});
