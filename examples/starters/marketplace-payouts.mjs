import { runStarter } from './_run.mjs';
runStarter('Marketplace seller payout', { tenantId: 'marketplace',
  applicationId: 'payouts', businessReference: 'seller-1048-june',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
  asset: 'XLM', amount: '250' });
