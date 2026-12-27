// Shared starter runner: one core, three scenarios. SIMULATION only —
// no signing, no submission; your existing signer stays yours.
import { PraesidiumClient, verifyEvidencePassport }
  from '../../src/obligation.mjs';
export function runStarter(name, obligationInput) {
  const client = new PraesidiumClient();
  const { obligation } = client.createObligation(obligationInput);
  const api = client.authorizeAttempt(obligation.id, { channel: 'api' });
  const worker = client.authorizeAttempt(obligation.id,
    { channel: 'worker-retry' });
  client.recordSubmission(obligation.id,
    { claimId: api.claimId, txHash: 'b'.repeat(64), uncertain: true });
  const held = client.authorizeAttempt(obligation.id,
    { channel: 'manual-retry' });
  const passport = client.exportPassport(obligation.id);
  console.log(`${name} (SIMULATION): api=${api.decision} `
    + `worker=${worker.decision} after-unknown=${held.decision} `
    + `passport=${verifyEvidencePassport(passport).ok ? 'valid' : 'INVALID'} `
    + `settlement=${passport.settlement.status}`);
}
