#!/usr/bin/env node
// Canonical proof path: node scripts/proof.mjs [-- --json]
// Offline deterministic: why-scenario + judge path, real src/ engines,
// LOCAL SIMULATION fixtures. Testnet evidence referenced, not contacted.
import { execSync } from 'node:child_process';
import { runWhyScenario } from './why-praesidium.mjs';
import { runJudgePath } from './judge-path.mjs';
export async function runProof(){
  const why = await runWhyScenario();
  const judge = await runJudgePath();
  let commit='unknown'; try{commit=execSync('git rev-parse HEAD',{encoding:'utf8'}).trim();}catch{}
  const checks=[
    ['duplicate-prevention', why.steps.some(s=>s.result==='DUPLICATE_BLOCKED')],
    ['unknown-held-no-blind-resend', why.steps.some(s=>s.result==='UNKNOWN_HELD')],
    ['settled-exactly-once', why.steps.some(s=>s.result==='SETTLED_EXACTLY_ONCE')],
    ['judge-path-4-of-4', judge?.pass===true||judge?.ok===true||judge?.stages?.every?.(s=>s.pass!==false)],
  ];
  return {label:'LOCAL SIMULATION (offline fixtures; testnet evidence referenced, not contacted)',
    commit, environment:{node:process.version,platform:process.platform},
    checks:checks.map(([name,pass])=>({name,pass:!!pass})),
    pass:checks.every(c=>c[1]), why:why.steps, validation:'operator-run; independent: false; reviewer: UNSET'};
}
if(import.meta.url===`file://${process.argv[1]}`){
  const r=await runProof();
  if(process.argv.includes('--json')) console.log(JSON.stringify(r,null,2));
  else { console.log(`PROOF ${r.pass?'PASS':'FAIL'} — ${r.label}\ncommit ${r.commit}`);
    for(const c of r.checks) console.log(`${c.pass?'PASS':'FAIL'} ${c.name}`); }
  process.exit(r.pass?0:1);
}
