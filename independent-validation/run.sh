#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
git rev-parse HEAD
node --version
npm run proof -- --json | tee independent-validation/actual-output.json
npm run judge:path
