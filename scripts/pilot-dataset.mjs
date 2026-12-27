#!/usr/bin/env node
// Self-service pilot on YOUR payout-attempt dataset: replay your rows
// before (no protection) vs after (real Praesidium guard), get a
// hash-sealed report (JSON + Markdown) you can check later.
//
// Usage:
//   node scripts/pilot-dataset.mjs -- --csv docs/examples/pilot-dataset-sample.csv
//   node scripts/pilot-dataset.mjs -- --csv your-attempts.csv --out pilot-report [--force]
//
// CSV columns: obligation_id,payer,beneficiary,amount required;
// channel (api|worker-retry|manual-retry|scheduled-retry|recovery|other),
// asset, outcome (settled|unknown|failed) optional. One row per
// execution attempt, in the order they happened. Secret keys refused.
// This is not a pilot: pilot count stays 0. Exit 0 = report written,
// 2 = invalid input / refusal.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parsePilotDatasetCsv, runPilotDataset,
  formatPilotDatasetMarkdown } from '../src/internal/pilot-dataset.mjs';

const argv = process.argv.slice(2);
const arg = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : null;
};
if (argv.includes('--help') || argv.includes('-h') || !arg('csv')) {
  console.log('Usage: node scripts/pilot-dataset.mjs -- --csv <file> '
    + '[--out <prefix>] [--force]\n'
    + 'CSV: obligation_id,payer,beneficiary,amount required; '
    + 'channel,asset,outcome optional. Writes <out>.json + <out>.md. '
    + 'Operator-supplied data replay; not a pilot (pilot 0).');
  process.exit(argv.includes('--help') || argv.includes('-h') ? 0 : 2);
}
try {
  const rows = parsePilotDatasetCsv(readFileSync(arg('csv'), 'utf8'));
  const report = runPilotDataset(rows);
  const out = (arg('out') ?? 'pilot-dataset-report')
    .replace(/\.(json|md)$/, '');
  for (const ext of ['json', 'md'])
    if (existsSync(`${out}.${ext}`) && !argv.includes('--force'))
      throw new Error(`${out}.${ext} exists; pass --force to overwrite`);
  writeFileSync(`${out}.json`, JSON.stringify(report, null, 2) + '\n');
  writeFileSync(`${out}.md`, formatPilotDatasetMarkdown(report));
  console.log(`rows=${report.rows} obligations=${report.obligations} `
    + `before: ${report.before.duplicateExecutions} duplicate executions `
    + `(exposure ${report.before.duplicateExposure}); after: `
    + `${report.after.duplicatesBlocked} blocked, `
    + `${report.after.conflicts} conflicts, `
    + `${report.after.unknownHeld} UNKNOWN held`);
  console.log(`report: ${out}.json + ${out}.md · hash ${report.reportHash}`);
  console.log(report.label);
} catch (e) {
  console.error(`pilot:dataset refused: ${e.message}`);
  process.exit(2);
}
