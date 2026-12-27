#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
git rev-parse HEAD
node --version
node scripts/proof.mjs -- --json | tee independent-validation/actual-output.json
npm run demo:60
