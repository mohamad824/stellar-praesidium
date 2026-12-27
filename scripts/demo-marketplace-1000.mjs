#!/usr/bin/env node
// Marketplace demo: 1,000 simulated seller payouts through the real
// cross-channel guard. SIMULATION — nothing signed/submitted/settled.
import * as S from '@stellar/stellar-sdk';
import { createHash } from 'node:crypto';
import { buildMarketplaceDemo1000 } from '../src/internal/marketplace-risk.mjs';
const key = (label) => S.StrKey.encodeEd25519PublicKey(
  createHash('sha256').update(label).digest());
const demo = buildMarketplaceDemo1000({
  sender: key('praesidium-demo1000-sender'),
  issuer: key('praesidium-demo1000-usdc-issuer'),
  destinations: Array.from({ length: 1000 },
    (_, i) => key(`praesidium-demo1000-seller-${i + 1}`)),
});
const e = demo.dashboard.exposure;
console.log(`[${demo.classification}] ${demo.label}`);
console.log(`payouts=${demo.payouts} attempts=${demo.attempts} receipts=${demo.decisionReceipts} chainValid=${demo.decisionChainValid}`);
for (const [d, v] of Object.entries(e.byDecision))
  if (v.count) console.log(`${d}: ${v.count} attempts, ${v.amount} USDC`);
console.log(`permitted=${e.permittedAmount} USDC duplicatePrevented=${e.duplicatePreventedAmount} USDC atRisk=${e.atRiskAmount} USDC (${e.atRiskShareBps} bps)`);
console.log(`risk=${demo.dashboard.riskLevel} profile=${demo.dashboard.profile.id} recoveryQueue=${demo.dashboard.recoveryQueue.length}`);
for (const r of demo.dashboard.reasons) console.log(`- ${r}`);
console.log('Pilot 0, independent reviewer 0, not production-ready.');
