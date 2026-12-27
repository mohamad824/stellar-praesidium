import { runStarter } from './_run.mjs';
runStarter('Payroll batch disbursement', { tenantId: 'payroll-co',
  applicationId: 'payroll', businessReference: 'payroll-2026-06-emp-77',
  payer: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
  beneficiary: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6PV',
  asset: 'XLM', amount: '1200' });
