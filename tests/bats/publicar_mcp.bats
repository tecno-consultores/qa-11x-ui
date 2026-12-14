#!/usr/bin/env bats
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# BATS offline coverage suite for scripts/publicar-mcp.sh (REQ-005, REQ-007, QA-GIT-GATE-01)

setup() {
  REPO_SRC="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd)"
  SCRIPT="${REPO_SRC}/scripts/publicar-mcp.sh"
  TMP_WORK="$(mktemp -d)"
  STUB_BIN="${TMP_WORK}/bin"
  mkdir -p "${STUB_BIN}" "${TMP_WORK}/repo/.antigravity-plugin"
  cp "${REPO_SRC}/package.json" "${TMP_WORK}/repo/package.json"
  cp "${REPO_SRC}/server.json" "${TMP_WORK}/repo/server.json"
  cp "${REPO_SRC}/.antigravity-plugin/plugin.json" "${TMP_WORK}/repo/.antigravity-plugin/plugin.json"

  cat >"${STUB_BIN}/docker" <<'STUBEOF'
#!/usr/bin/env bash
set -euo pipefail
echo "DOCKER_CALL: $*" >>"${DOCKER_LOG}"
if [ "${DOCKER_MODE:-ok}" = "leak_src" ] && [[ "$*" == *"pnpm pack --dry-run"* ]]; then
  echo "src/server/index.ts"
  exit 0
fi
if [[ "$*" == *"pnpm pack --dry-run"* ]]; then
  echo "dist/app/studio.html"
  echo "dist/server/index.js"
  exit 0
fi
exit 0
STUBEOF
  chmod +x "${STUB_BIN}/docker"
  export DOCKER_BIN="${STUB_BIN}/docker"
  export DOCKER_LOG="${TMP_WORK}/docker.log"
  export QA11X_REPO_ROOT="${TMP_WORK}/repo"
  unset NPM_TOKEN NPM_OTP MCP_GITHUB_TOKEN CI GITHUB_ACTIONS QA11X_FORCE_EUID MCP_PUBLISHER_ARCH || true
}

teardown() {
  rm -rf "${TMP_WORK}"
}

@test "REQ-005: --help prints usage and exits 0" {
  run bash "${SCRIPT}" --help
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"@sinfallas/qa-11x-ui"* ]]
}

@test "REQ-005: rejects unknown options and missing --otp values fail-closed" {
  run bash "${SCRIPT}" --unknown-flag
  [ "${status}" -ne 0 ]

  run bash "${SCRIPT}" --otp
  [ "${status}" -ne 0 ]

  run bash "${SCRIPT}" --otp=
  [ "${status}" -ne 0 ]
}

@test "REQ-005: refuses host root (EUID=0) and CI live publishing (QA-GIT-GATE-01)" {
  QA11X_FORCE_EUID=0 QA11X_DOCKERENV_PATH="${TMP_WORK}/no-dockerenv" run bash "${SCRIPT}" --dry-run
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"root"* ]]

  CI=true run bash "${SCRIPT}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"QA-GIT-GATE-01"* ]]
}

@test "REQ-005: fails closed when package.json or server.json is missing" {
  rm -f "${TMP_WORK}/repo/server.json"
  run bash "${SCRIPT}" --dry-run --skip-tests
  [ "${status}" -ne 0 ]
}

@test "REQ-005: dry-run npmjs + registry completes offline without publishing" {
  run bash "${SCRIPT}" --dry-run --registry --otp 123456
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Simulación local completada"* ]]
  grep -q "pnpm pack --dry-run" "${DOCKER_LOG}"
}

@test "REQ-005: dry-run rejects leaked src/ or .map files from pnpm pack" {
  DOCKER_MODE=leak_src run bash "${SCRIPT}" --dry-run --skip-tests
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Pre-Pack"* ]]
}

@test "REQ-005: registry-only dry-run validates amd64, arm64, and rejects unsupported arch" {
  MCP_PUBLISHER_ARCH=x86_64 run bash "${SCRIPT}" --registry-only --dry-run
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Dry-run offline certificado"* ]]

  MCP_PUBLISHER_ARCH=arm64 run bash "${SCRIPT}" --registry-only --dry-run
  [ "${status}" -eq 0 ]

  MCP_PUBLISHER_ARCH=mips64 run bash "${SCRIPT}" --registry-only --dry-run
  [ "${status}" -ne 0 ]
}

@test "REQ-005: live publish requires valid NPM_TOKEN and enforces 0600 on .env" {
  run bash "${SCRIPT}" --skip-tests
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"NPM_TOKEN"* ]]

  cat >"${TMP_WORK}/repo/.env" <<'ENVEOF'
NPM_TOKEN="npm_realTestToken1234567890"
MCP_GITHUB_TOKEN='ghp_realTestToken1234567890'
ENVEOF
  chmod 644 "${TMP_WORK}/repo/.env"

  run bash "${SCRIPT}" --skip-tests --registry --otp=654321
  [ "${status}" -eq 0 ]
  perms="$(stat -c "%a" "${TMP_WORK}/repo/.env")"
  [ "${perms}" = "600" ]
  grep -q "pnpm publish --access public" "${DOCKER_LOG}"
  grep -q "mcp-publisher" "${DOCKER_LOG}"
}

@test "REQ-007: .env without optional keys still succeeds in dry-run and covers live single-target branches" {
  echo "UNRELATED_VAR=1" >"${TMP_WORK}/repo/.env"
  chmod 600 "${TMP_WORK}/repo/.env"
  run bash "${SCRIPT}" --dry-run --skip-tests
  [ "${status}" -eq 0 ]

  NPM_TOKEN="npm_xxxxxxxx" run bash "${SCRIPT}" --skip-tests
  [ "${status}" -ne 0 ]

  MCP_PUBLISHER_ARCH=x86_64 run bash "${SCRIPT}" --registry-only
  [ "${status}" -eq 0 ]
  grep -q "MCP_AUTH=github" "${DOCKER_LOG}"

  NPM_TOKEN="npm_liveOnlyToken987654321" run bash "${SCRIPT}" --skip-tests
  [ "${status}" -eq 0 ]
  grep -q "pnpm_config_verify_deps_before_run=false" "${DOCKER_LOG}"
}
