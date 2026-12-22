#!/usr/bin/env bats
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# BATS tests for qa-11x-ui operational scripts & CON-12 preview-ui.sh hardening.

setup() {
  REPO_ROOT="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd -P)"
  TMP_WORK="$(mktemp -d /tmp/qa-11x-ui-ops-bats.XXXXXX)"
}

teardown() {
  rm -rf "${TMP_WORK}"
}

@test "CON-12: preview-ui.sh rejects symlink bundle with QA-UI-003 and embeds OSHP headers + --read-only" {
  printf '<html>ok</html>\n' >"${TMP_WORK}/real.html"
  ln -s "${TMP_WORK}/real.html" "${TMP_WORK}/link.html"

  run env QA_UI_BUNDLE_FILE="${TMP_WORK}/link.html" QA_UI_SKIP_BUILD=1 \
    bash "${REPO_ROOT}/scripts/preview-ui.sh" --check --json
  [ "$status" -eq 1 ]
  [[ "$output" == *"QA-UI-003"* ]]

  grep -q -- '--read-only' "${REPO_ROOT}/scripts/preview-ui.sh"
  grep -q -- 'X-Frame-Options' "${REPO_ROOT}/scripts/preview-ui.sh"
  grep -q -- 'Cross-Origin-Opener-Policy' "${REPO_ROOT}/scripts/preview-ui.sh"
}

@test "CON-30: scripts/limpieza.sh and scripts/actualizar-grafos-graphify.sh are executable and parse cleanly" {
  [ -x "${REPO_ROOT}/scripts/limpieza.sh" ]
  [ -x "${REPO_ROOT}/scripts/actualizar-grafos-graphify.sh" ]
  run bash -n "${REPO_ROOT}/scripts/limpieza.sh"
  [ "$status" -eq 0 ]
  run bash -n "${REPO_ROOT}/scripts/actualizar-grafos-graphify.sh"
  [ "$status" -eq 0 ]
}
