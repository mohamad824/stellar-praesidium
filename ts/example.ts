// TypeScript consumer example for the Stellar Praesidium core API.
// Type-check only: `npm run typecheck`. Protect / Recover / Verify.
// The full golden path, typed: create -> ALLOW -> DUPLICATE ->
// CONFLICT -> UNKNOWN -> settlement -> passport. Always await:
// memory/file stores answer synchronously, PostgreSQL returns
// promises, and the declarations say MaybePromise accordingly.
import {
  PraesidiumClient, MemoryObligationStore, verifyEvidencePassport,
  verifyDecisionChain, validateDestination,
  type ObligationInput, type Decision, type AttemptResult,
  type ObligationStore,
} from 'stellar-praesidium';

const dest = validateDestination(
  'GDJEHHB2ZSHBCEDPSMW6ESQXO4W7ECT2A7VRHKHIPEYW6NXMTVSA37XJ');
if (!dest.ok) throw new Error(dest.errors.join('; '));

const store: ObligationStore = new MemoryObligationStore();
const client = new PraesidiumClient({ store });
const input: ObligationInput = {
  tenantId: 'my-marketplace', applicationId: 'payouts',
  businessReference: 'seller-1048-june',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQDZ7H',
  asset: 'XLM', amount: '250.0000000', network: 'testnet', memo: '',
};

async function goldenPath(): Promise<Decision[]> {
  const made = await client.createObligation(input);
  if (!made.ok) throw new Error(made.errors.join('; '));
  const api: AttemptResult =
    await client.authorizeAttempt(made.obligation.id,
      { channel: 'api' });
  // Signer boundary: only the ALLOW holder may sign, outside
  // Praesidium. Praesidium never signs or submits.
  const worker = await client.evaluateAttempt(input,
    { channel: 'worker-retry' });
  const conflict = await client.evaluateAttempt(
    { ...input, amount: '500.0000000' },
    { channel: 'manual-resend' });
  if (conflict.decision === 'CONFLICT')
    console.log('changed:', conflict.conflictFields);
  await client.recordSubmission(made.obligation.id,
    { claimId: api.claimId ?? '', txHash: 'a1'.repeat(32),
      uncertain: true });
  const held = await client.evaluateAttempt(input,
    { channel: 'worker-retry' });
  const settled = await client.verifySettlement(made.obligation.id, {
    found: true, complete: true, operationMatches: true,
    hash: 'a1'.repeat(32), ledger: 6483203, successful: true });
  const proven: boolean = settled.settlementProven;
  const record = await client.getAssuranceRecord(made.obligation.id);
  if (record && 'receipts' in record)
    console.log('chain ok:', verifyDecisionChain(record.receipts).ok);
  const passport = await client.exportPassport(made.obligation.id);
  if (passport)
    console.log('passport ok:', verifyEvidencePassport(passport).ok,
      'settlementProven:', proven);
  return [api.decision, worker.decision, conflict.decision,
    held.decision];
}
void goldenPath();

// Negative checks: the declarations must reject these.
// @ts-expect-error amount must be a decimal string, not a number
const badInput: ObligationInput = { ...input, amount: 250 };
// @ts-expect-error tenantId is required identity, not optional
const noTenant: ObligationInput = { businessReference: 'x',
  payer: input.payer, beneficiary: input.beneficiary,
  asset: 'XLM', amount: '1' };
console.log(badInput, noTenant);
