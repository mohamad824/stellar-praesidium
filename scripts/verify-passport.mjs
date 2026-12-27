#!/usr/bin/env node
// Standalone evidence-passport verifier: no Praesidium instance, no
// network. Usage: node scripts/verify-passport.mjs <passport.json>
// Exit 0 = integrity verified (authenticity/settlement levels are
// reported separately; hashes alone never prove either).
import { readFileSync } from 'node:fs';
import { verifyEvidencePassport } from '../src/obligation.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/verify-passport.mjs <passport.json>');
  process.exit(2);
}
const passport = JSON.parse(readFileSync(file, 'utf8'));
const result = verifyEvidencePassport(passport);
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
