#!/usr/bin/env bats
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# BATS offline coverage suite for scripts/preview-ui.sh (M-08, QA-CLI-DUAL-UX-01, QA-AI-TOKEN-ECON-01)

setup() {
  REPO_SRC="$(cd "${BATS_TEST_DIRNAME}/../.." && pwd)"
  SCRIPT="${REPO_SRC}/scripts/preview-ui.sh"
  TMP_WORK="$(cd "$(mktemp -d)" && pwd)"
  STUB_BIN="${TMP_WORK}/bin"
  DIST_APP="${TMP_WORK}/dist/app"
  mkdir -p "${STUB_BIN}" "${DIST_APP}"

  export BUNDLE_PATH="${DIST_APP}/studio.html"
  export DOCKER_LOG="${TMP_WORK}/docker.log"
  export MAKE_LOG="${TMP_WORK}/make.log"

  cat >"${STUB_BIN}/docker" <<'STUBEOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'DOCKER_CALL: %s\n' "$*" >>"${DOCKER_LOG}"
exit 0
STUBEOF
  chmod +x "${STUB_BIN}/docker"

  cat >"${STUB_BIN}/make" <<'STUBEOF'
#!/usr/bin/env bash
set -euo pipefail
printf 'MAKE_CALL: %s\n' "$*" >>"${MAKE_LOG}"
if [ "${MAKE_MODE:-ok}" = "fail" ]; then
  exit 2
fi
mkdir -p "$(dirname "${QA_UI_BUNDLE_FILE}")"
printf '<!doctype html><html><body>stub studio</body></html>\n' >"${QA_UI_BUNDLE_FILE}"
exit 0
STUBEOF
  chmod +x "${STUB_BIN}/make"

  export QA_UI_DOCKER_BIN="${STUB_BIN}/docker"
  export QA_UI_MAKE_BIN="${STUB_BIN}/make"
  export QA_UI_BUNDLE_FILE="${BUNDLE_PATH}"
  unset PREVIEW_PORT QA_UI_SKIP_BUILD MAKE_MODE || true
}

teardown() {
  rm -rf "${TMP_WORK}"
}

assert_compact_json_common() {
  local payload="$1"
  /usr/bin/python3 -c '
import json, sys
raw = sys.argv[1]
assert "\n" not in raw, f"JSON must be single-line: {raw!r}"
assert "\x1b" not in raw, f"ANSI escape found in JSON: {raw!r}"
raw_len = len(raw.encode("utf-8"))
assert raw_len <= 2048, f"JSON exceeds 2048 B: {raw_len}"
data = json.loads(raw)
assert isinstance(data, dict)
assert json.dumps(data, separators=(",", ":"), ensure_ascii=False) == raw, f"JSON not compact: {raw!r}"
assert data.get("script") == "preview-ui.sh"
' "${payload}"
}

@test "M-08: -h and --help print usage, flags, env vars, exit codes, examples and exit 0" {
  run bash "${SCRIPT}" --help
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Usage:"* ]]
  [[ "${output}" == *"--check"* ]]
  [[ "${output}" == *"--json"* ]]
  [[ "${output}" == *"-h, --help"* ]]
  [[ "${output}" == *"PREVIEW_PORT"* ]]
  [[ "${output}" == *"QA_UI_SKIP_BUILD"* ]]
  [[ "${output}" == *"QA_UI_DOCKER_BIN"* ]]
  [[ "${output}" == *"Exit Codes:"* ]]
  [[ "${output}" == *"Examples:"* ]]

  run bash "${SCRIPT}" -h
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Usage:"* ]]
}

@test "M-08: --check validates existing bundle without calling make" {
  printf '<!doctype html><html><body>ready</body></html>\n' >"${BUNDLE_PATH}"

  run bash "${SCRIPT}" --check
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"OK: ${BUNDLE_PATH} ready ("*" bytes)."* ]]
  [ ! -f "${MAKE_LOG}" ]
}

@test "M-08: --check --json emits valid compact single-line ANSI-free JSON <= 2048 B" {
  printf '<!doctype html><html><body>ready-json</body></html>\n' >"${BUNDLE_PATH}"

  PREVIEW_PORT=4188 run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 0 ]
  [ ! -f "${MAKE_LOG}" ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, os, sys
data = json.loads(sys.argv[1])
assert data["status"] == "PASS"
assert data["bundle_path"] == os.environ["BUNDLE_PATH"]
assert data["bundle_bytes"] == os.path.getsize(os.environ["BUNDLE_PATH"])
assert data["port"] == 4188
assert data["max_bytes"] == 2097152
' "${output}"
}

@test "M-08: missing bundle triggers offline make build fallback when QA_UI_SKIP_BUILD is unset" {
  rm -f "${BUNDLE_PATH}"

  run bash "${SCRIPT}" --check
  [ "${status}" -eq 0 ]
  [ -f "${BUNDLE_PATH}" ]
  grep -q "MAKE_CALL: -C .* build" "${MAKE_LOG}"
  [[ "${output}" == *"building offline via make build"* ]]
  [[ "${output}" == *"OK: ${BUNDLE_PATH} ready"* ]]

  rm -f "${BUNDLE_PATH}" "${MAKE_LOG}"
  run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 0 ]
  [ -f "${BUNDLE_PATH}" ]
  grep -q "MAKE_CALL: -C .* build" "${MAKE_LOG}"
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "PASS"
assert data["max_bytes"] == 2097152
' "${output}"
}

@test "M-08: missing bundle fails closed with exit 1 when QA_UI_SKIP_BUILD=1 or make build fails" {
  rm -f "${BUNDLE_PATH}"

  QA_UI_SKIP_BUILD=1 run bash "${SCRIPT}" --check
  [ "${status}" -eq 1 ]
  [ ! -f "${MAKE_LOG}" ]
  [[ "${output}" == *"QA-UI-001"* ]]

  QA_UI_SKIP_BUILD=1 run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 1 ]
  [ ! -f "${MAKE_LOG}" ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-UI-001"
assert data["exit_code"] == 1
assert data["max_bytes"] == 2097152
' "${output}"

  MAKE_MODE=fail run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 1 ]
  grep -q "MAKE_CALL: -C .* build" "${MAKE_LOG}"
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-UI-001"
assert data["exit_code"] == 1
' "${output}"
}

@test "M-08: rejects oversized (>= 2 MiB) and empty (0 B) bundles fail-closed with exit 1" {
  dd if=/dev/zero of="${BUNDLE_PATH}" bs=1024 count=2048 2>/dev/null

  run bash "${SCRIPT}" --check
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"QA-UI-002"* ]]

  run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 1 ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-UI-002"
assert data["exit_code"] == 1
assert data["bundle_bytes"] == 2097152
assert data["max_bytes"] == 2097152
' "${output}"

  : >"${BUNDLE_PATH}"
  run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 1 ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-UI-002"
assert data["bundle_bytes"] == 0
' "${output}"
}

@test "M-08: unknown flag and invalid PREVIEW_PORT exit 2 with QA-CLI-002 (plain and --json)" {
  run bash "${SCRIPT}" --unknown-flag
  [ "${status}" -eq 2 ]
  [[ "${output}" == *"QA-CLI-002"* ]]

  run bash "${SCRIPT}" --unknown-flag --json
  [ "${status}" -eq 2 ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-CLI-002"
assert data["exit_code"] == 2
assert "--unknown-flag" in data["message"]
' "${output}"

  run bash "${SCRIPT}" --json '--bad"arg\esc'
  [ "${status}" -eq 2 ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-CLI-002"
assert data["message"] == "Unknown option: --bad\"arg\\esc"
' "${output}"

  PREVIEW_PORT=abc run bash "${SCRIPT}" --check --json
  [ "${status}" -eq 2 ]
  assert_compact_json_common "${output}"
  /usr/bin/python3 -c '
import json, sys
data = json.loads(sys.argv[1])
assert data["status"] == "FAIL"
assert data["code"] == "QA-CLI-002"
assert data["exit_code"] == 2
' "${output}"

  PREVIEW_PORT=70000 run bash "${SCRIPT}" --check
  [ "${status}" -eq 2 ]
  [[ "${output}" == *"QA-CLI-002"* ]]
}

@test "M-08: live preview launches non-root hardened Docker container with :ro mount" {
  printf '<!doctype html><html><body>live-preview</body></html>\n' >"${BUNDLE_PATH}"

  PREVIEW_PORT=4190 run bash "${SCRIPT}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"http://127.0.0.1:4190/studio.html"* ]]
  grep -q -- "DOCKER_CALL: run --rm --restart=no" "${DOCKER_LOG}"
  grep -q -- "--cap-drop=ALL" "${DOCKER_LOG}"
  grep -q -- "--security-opt=no-new-privileges:true" "${DOCKER_LOG}"
  grep -q -- "-p 127.0.0.1:4190:4173" "${DOCKER_LOG}"
  grep -q -- "-v ${DIST_APP}:/srv:ro" "${DOCKER_LOG}"
  grep -q -- "-w /srv" "${DOCKER_LOG}"
  grep -q -- "sinfallas/base-node-ionic:26@sha256:" "${DOCKER_LOG}"
  grep -q -- "node -e" "${DOCKER_LOG}"
}
