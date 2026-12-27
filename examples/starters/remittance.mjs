import { runStarter } from './_run.mjs';
runStarter('Remittance multi-channel', { tenantId: 'remit-co',
  applicationId: 'remittance', businessReference: 'remit-order-991',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
  asset: 'XLM', amount: '75' });
