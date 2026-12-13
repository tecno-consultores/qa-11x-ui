#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Level-1 technical cache cleanup for qa-11x-ui (preserves reports and Docker images)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

rm -rf \
  "${REPO_ROOT}/.vite" \
  "${REPO_ROOT}/.eslintcache" \
  "${REPO_ROOT}/.nyc_output" \
  "${REPO_ROOT}/.stryker-tmp" \
  "${REPO_ROOT}/coverage"

echo "✔ [qa-clean] Level-1 technical caches removed (reports & Docker images preserved)."
