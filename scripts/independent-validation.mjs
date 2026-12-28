// Independent-validation aggregator (clean-room friendly).
//
//   node scripts/independent-validation.mjs            print aggregated JSON
//   node scripts/independent-validation.mjs -- --write regenerate
//     docs/VALIDATION-RESULTS.json + docs/VALIDATION-REPORT.md
//   node scripts/independent-validation.mjs -- --check verify the committed
//     pair still satisfies the honesty invariants (exit 1 if not)
//
// "Clean-room": run it in a fresh clone after `npm ci`; it reads only
// committed evidence files and records who ran it. It distinguishes five evidence classes and
// never upgrades one into another:
//
//   author      operator-run results by the project author/agent
//   ci          GitHub Actions workflows present in the repo; a green
//               run is verified on GitHub, not asserted by this file
//   external    independent reviewer reproduction — NOT_PROVEN while
//               reviewer count is 0; only a published attestation by
//               someone other than the author can change this, and
//               this script refuses to set it from local data
//   pilot       customer/operator pilot — NOT_PROVEN while pilot is 0
//   production  production deployment — NOT_PROVEN, not production-ready
//
// Invariants enforced (fail closed): pilot metrics, the sync
// companion, and this aggregation must agree that pilot = 0,
// independent reviewer = false/0, security audit = false, and
// production deployment proven = false, until real evidence replaces
// those zeros through the normal docs-sync process.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const readJson = p => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const maybeJson = p => existsSync(new URL(p, root)) ? readJson(p) : null;

export function checkHonestyInvariants({ companion, pilotMetrics }) {
  const errors = [];
  const h = companion?.honestStatus ?? {};
  if (h.customerPilot !== 0)
    errors.push(`companion customerPilot must be 0, got ${h.customerPilot}`);
  if (h.independentReviewer !== false)
    errors.push('companion independentReviewer must be false until a '
      + 'reviewer publishes');
  if (h.independentValidation !== false)
    errors.push('companion independentValidation must be false');
  if (h.securityAudit !== false)
    errors.push('companion securityAudit must be false (no audit yet)');
  if (h.productionDeploymentProven !== false)
    errors.push('companion productionDeploymentProven must be false');
  if (!pilotMetrics) errors.push('docs/PILOT-METRICS.json missing');
  else {
    if (pilotMetrics.pilot?.externalOperators !== 0)
      errors.push('PILOT-METRICS externalOperators must be 0');
    if (pilotMetrics.pilot?.willingnessToPay?.measured !== false)
      errors.push('PILOT-METRICS willingnessToPay.measured must be false');
    if (pilotMetrics.productionReady !== false)
      errors.push('PILOT-METRICS productionReady must be false');
  }
  return errors;
}

export async function buildValidationResults({
  runner = process.env.PRAESIDIUM_RUNNER
    || 'project operator (NOT an independent reviewer)',
} = {}) {
  const companion = readJson('docs/INDEPENDENT-VALIDATION.json');
  const pilotMetrics = maybeJson('docs/PILOT-METRICS.json');
  const distributed = maybeJson('docs/DISTRIBUTED-RELIABILITY.json');
  const errors = checkHonestyInvariants({ companion, pilotMetrics });
  if (errors.length)
    throw new Error(`honesty invariants violated: ${errors.join('; ')}`);
  const validateSrc = readFileSync(
    new URL('scripts/validate.mjs', root), 'utf8');
  const jsExpected = Number(validateSrc.match(/expect (\d+) pass/)?.[1]);
  const workflows = readdirSync(new URL('.github/workflows/', root))
    .filter(f => f.endsWith('.yml')).sort();
  // Anchor-bound: the pair cites the product anchor recorded in the
  // companion (finalCommit), resolved to its full hash — never HEAD
  // at generation time and never a hand-spliced hash.
  let commit = 'unknown';
  const anchorShort = companion?.testResults?.finalCommit;
  try {
    commit = execSync(
      `git rev-parse ${anchorShort ? `${anchorShort}^{commit}` : 'HEAD'}`,
      { encoding: 'utf8' }).trim();
  } catch { /* recorded unknown */ }
  return {
    kind: 'stellar-praesidium/validation-results',
    generatedAt: new Date().toISOString(), commit, runner,
    note: 'Aggregated from committed evidence. Author/CI evidence is not external validation; '
      + 'external, pilot, and production stay NOT_PROVEN until real '
      + 'evidence exists. Publish pass or fail.',
    categories: {
      author: { status: 'PROVEN_OPERATOR_RUN',
        jsSuiteExpectedPass: jsExpected,
        evidence: ['TEST-RESULTS.md', 'docs/INDEPENDENT-VALIDATION.json',
          'node scripts/proof.mjs'] },
      ci: { status: 'WORKFLOWS_PRESENT_GREEN_VERIFIED_ON_GITHUB',
        workflows, workflowCount: workflows.length,
        note: 'This aggregator does not assert a green run; check '
          + 'GitHub Actions for the commit above. Two-VM chaos run '
          + 'id is recorded in docs/DISTRIBUTED-RELIABILITY.json.',
        distributed: distributed ? {
          proven: distributed.proven.map(p => p.claim),
          notProven: distributed.notProven } : null },
      external: { status: 'NOT_PROVEN', independentReviewer: 0,
        securityAudit: false,
        howToChange: 'someone other than the author clones, runs '
          + 'npm run validate, and publishes validation-report.json '
          + 'via docs/REVIEWER-RESULT-TEMPLATE.md (pass or fail)' },
      pilot: { status: 'NOT_PROVEN', externalOperators: 0,
        willingnessToPayMeasured: false,
        howToChange: 'one external operator runs the self-serve '
          + 'testnet pilot kit (docs/PILOT-KIT.md) and publishes '
          + 'metrics/feedback; a dry run is not a pilot' },
      production: { status: 'NOT_PROVEN', productionReady: false,
        deploymentProven: false,
        howToChange: 'a real operator deployment on mainnet with '
          + 'published operational evidence; testnet proof is not '
          + 'production proof' },
    },
    pilot: 0, independentReviewer: 0, productionReady: false,
  };
}

export function renderValidationReport(r, { commit } = {}) {
  const c = r.categories;
  return `# Validation report — author / CI / external / pilot / production

<!-- docs-consistency: v1
status: current
commit: ${commit ?? r.commit.slice(0, 7)}
timestamp: ${r.generatedAt}
reproduction: node scripts/independent-validation.mjs -- --write
result: author operator-run + CI workflows present; external/pilot/production NOT_PROVEN (pilot 0, reviewer 0); JS suite expected ${c.author.jsSuiteExpectedPass} pass
validation: operator-run
-->

Generated ${r.generatedAt} at commit \`${r.commit}\` by ${r.runner}.
Machine-readable companion: docs/VALIDATION-RESULTS.json.
${r.note}

| Category | Status | Evidence / how it changes |
|---|---|---|
| Author (operator-run) | ${c.author.status} | JS suite expected ${c.author.jsSuiteExpectedPass} pass (scripts/validate.mjs); evidence: ${c.author.evidence.join(', ')} |
| CI | ${c.ci.status} | ${c.ci.workflowCount} workflows in .github/workflows/; ${c.ci.note} |
| External (independent reviewer) | ${c.external.status} | reviewer 0, no security audit. To change: ${c.external.howToChange} |
| Pilot (customer/operator) | ${c.pilot.status} | external operators 0, willingness-to-pay not measured. To change: ${c.pilot.howToChange} |
| Production | ${c.production.status} | not production-ready, deployment not proven. To change: ${c.production.howToChange} |

Clean-room reproduction: \`git clone
https://github.com/mohamad824/stellar-praesidium && cd
stellar-praesidium && npm ci && node scripts/independent-validation.mjs --
--check\` (plus \`npm run validate\` for the full suite). A pass by
the author is still author evidence. Pilot 0, independent
reviewer 0, not production-ready.
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (process.argv.includes('--check')) {
      const committed = readJson('docs/VALIDATION-RESULTS.json');
      const fresh = await buildValidationResults();
      const problems = [];
      for (const k of ['external', 'pilot', 'production'])
        if (committed.categories?.[k]?.status !== 'NOT_PROVEN')
          problems.push(`committed ${k} status is not NOT_PROVEN`);
      if (committed.pilot !== 0 || committed.independentReviewer !== 0
        || committed.productionReady !== false)
        problems.push('committed honest zeros changed');
      if (!(fresh.categories.author.jsSuiteExpectedPass > 0))
        problems.push('fresh JS suite expectation missing');
      if (problems.length) throw new Error(problems.join('; '));
      console.log('VALIDATION-RESULTS check PASS: external/pilot/'
        + 'production NOT_PROVEN, pilot 0, reviewer 0');
    } else {
      const r = await buildValidationResults();
      if (process.argv.includes('--write')) {
        writeFileSync(new URL('../docs/VALIDATION-RESULTS.json',
          import.meta.url), JSON.stringify(r, null, 2) + '\n');
        writeFileSync(new URL('../docs/VALIDATION-REPORT.md',
          import.meta.url), renderValidationReport(r));
        console.log('wrote docs/VALIDATION-RESULTS.json + '
          + 'docs/VALIDATION-REPORT.md');
      } else console.log(JSON.stringify(r, null, 2));
    }
  } catch (e) { console.error(`FAIL ${e.message}`); process.exit(1); }
}
