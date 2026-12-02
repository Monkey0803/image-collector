#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
node --test tests/*.test.js
bash scripts/package-extension.sh
git diff --check
