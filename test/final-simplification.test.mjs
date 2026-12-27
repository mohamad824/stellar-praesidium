import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
test('one identity and one-sentence explanation in README',()=>{
  const r=read('README.md');
  assert.ok(r.includes('Stellar Praesidium — Cross-Channel Payment Intent Protection'));
  assert.ok(r.includes('prevents the same business payment from being executed twice across different channels'));
  assert.ok(r.includes('not a payment processor, wallet, or custodian'));
});
test('README read-five list has exactly five items',()=>{
  const r=read('README.md'); const sec=r.slice(r.indexOf('## Read only these five'),r.indexOf('Everything else'));
  assert.equal((sec.match(/^\d+\. /gm)||[]).length,5);
  assert.ok(r.split('\n').length<=190,'README stays scannable');
});
test('INDEX Layer 1 is the essential five only',()=>{
  const idx=read('docs/INDEX.md');
  const l1=idx.slice(idx.indexOf('### Layer 1'),idx.indexOf('### Layer 2'));
  for(const f of ['README.md','JUDGE-GUIDE.md','QUICKSTART.md','PROOF-MATRIX.md','MARKET-FIT.md'])
    assert.ok(l1.includes(f),f);
  assert.ok(!l1.includes('TOP5-JUDGE-PACKAGE'),'archive reports not in Layer 1');
  const s=read('index.html');
  assert.ok(s.includes('safely investigate uncertain outcomes'));
  for(const b of ['PROTECT','RECOVER','VERIFY']) assert.ok(s.includes(b));
});
test('README judge order: problem, scenario, benefits, workflow, demo, evidence',()=>{
  const r=read('README.md');
  const order=['## The problem','paying 500 sellers','## The solution','## How it works','## Quick start (5 steps)','## Proof and honest status','## Read only these five'];
  const idx=order.map(s=>r.indexOf(s));
  assert.ok(idx.every(i=>i>=0),order.join(','));
  assert.deepEqual(idx,[...idx].sort((a,b)=>a-b),'README sections in judge priority order');
  assert.ok(r.split('\n').length<=95,'README scannable in 30 seconds');
  const five=r.slice(r.indexOf('## Read only these five'),r.indexOf('Everything else'));
  for(const f of ['JUDGE-GUIDE.md','QUICKSTART.md','PROOF-MATRIX.md','MARKET-FIT.md','INDEX.md'])
    assert.ok(five.includes(f),f);
});
test('judge guide six questions; INDEX archive collapsed behind details',()=>{
  const j=read('docs/JUDGE-GUIDE.md');
  for(const q of ['## What problem does it solve?','## Who needs it?','## How does it work?','## What makes it different? (15 seconds)','## How can I verify the demo?','## What is proven, simulated, and not yet validated?'])
    assert.ok(j.includes(q),q);
  assert.ok(j.split('\n').length<=65,'judge guide readable in 60 seconds');
  const idx=read('docs/INDEX.md');
  assert.ok(!idx.includes('<details>'),'no archive wall in navigation');
  assert.ok(idx.indexOf('### Layer 1')<idx.indexOf('### Layer 3'),'essentials before evidence');
  assert.ok(idx.includes('186 dated/duplicate reports were removed'),'consolidation stated');
});
