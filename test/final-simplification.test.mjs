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
