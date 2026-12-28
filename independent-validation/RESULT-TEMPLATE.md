# Independent reproduction result — copy, fill, publish

Status (28 Dec 2026): **no independent reviewer has published a
result yet (reviewer 0, pilot 0).** Every committed report in this
repository is author/operator-run. This template is how that
changes: run the one command below from a clean clone, then publish
this file filled in — pass or fail. A failure with exact output is
valid reviewer evidence; do not silently fix and re-run to a pass.

```bash
git clone https://github.com/mohamad824/stellar-praesidium
cd stellar-praesidium && RIVF_SEED=<your-own-seed> ./verify.sh
```

Expected: `[PASS]` summary lines, `RESULT: PASS`, exit 0
(adversarial 11/11 suites, blind 80/80 for your seed). The run
rewrites `independent-validation/reports/*.json` in your clone —
attach or link that diff; it is your result.

---

## Result

- Reviewer (name/handle):
- Relationship to the author (independent = not the author; disclose
  any payment either way):
- Date:
- Commit (`git rev-parse HEAD`):
- Environment (OS, `python3 --version`, `node --version` if used):
- Seed (`RIVF_SEED` value you chose):
- Exact command(s) run:
- Exit code:
- Result: PASS / FAIL

## Unedited output

Paste the full SUMMARY block (or link the complete output):

```text
<RESULT: PASS / FAIL and the [PASS]/[FAIL] lines, exactly as printed>
```

- Reports diff / `independent-validation/reports/rivf-report.json` link:
- Issuer shown (stable pinned vs ephemeral — an ephemeral seal proves
  integrity only, not identity):

## Deviations and extra attacks

- Anything that differed from expected (counts, skips, errors),
  quoted exactly; write "none" if nothing differed:
- Additional attacks or checks you tried, and their outcomes:

## Verdict (your own words)

"Reproduced, claims hold within stated limits" and "could not
reproduce X" are both complete verdicts:

<verdict>

## Publish

Publish anywhere public and linkable, then send the link to the
repository (an issue or PR adding the link is welcome; the report
itself stays wherever you published it). Only a published result
from someone other than the author counts as independent
validation.
