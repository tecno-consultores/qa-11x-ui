#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Ephemeral read-only preview server for dist/app/studio.html (Rule Zero non-root Docker)

export LC_ALL=C
set -euo pipefail
shopt -u patsub_replacement 2>/dev/null || true

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BUNDLE_FILE="${QA_UI_BUNDLE_FILE:-${REPO_ROOT}/dist/app/studio.html}"
PREVIEW_PORT="${PREVIEW_PORT:-4173}"
SKIP_BUILD="${QA_UI_SKIP_BUILD:-0}"
DOCKER_BIN="${QA_UI_DOCKER_BIN:-docker}"
MAKE_BIN="${QA_UI_MAKE_BIN:-make}"
MAX_BYTES=2097152
NODE_IMG="sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9"

CHECK_ONLY=false
JSON_OUTPUT=false
SHOW_HELP=false
UNKNOWN_ARG=""
BUNDLE_BYTES=0

usage() {
  cat <<'EOF'
QA-11X Studio Preview Server (Rule Zero non-root Docker, read-only)
Usage: ./scripts/preview-ui.sh [OPTIONS]

Options:
  --check       Verify dist/app/studio.html exists and is < 2 MiB without starting server
  --json        Emit compact single-line ANSI-free JSON (<= 2 KB, for AI/CI automation)
  -h, --help    Show this help message and exit 0

Environment Variables:
  PREVIEW_PORT       Host loopback port mapped to container port 4173 (default: 4173)
  QA_UI_SKIP_BUILD   Set to 1 to fail closed if bundle is missing instead of running make build (default: 0)
  QA_UI_DOCKER_BIN   Docker executable override for testing/automation (default: docker)
  QA_UI_MAKE_BIN     Make executable override for testing/automation (default: make)
  QA_UI_BUNDLE_FILE  Bundle file path override (default: <repo>/dist/app/studio.html)

Exit Codes:
  0  Success (bundle verified or preview server exited cleanly)
  1  Missing bundle, oversized bundle (>= 2 MiB), or runtime error
  2  Invalid CLI usage or invalid environment parameter

Examples:
  ./scripts/preview-ui.sh --check
  ./scripts/preview-ui.sh --check --json
  QA_UI_SKIP_BUILD=1 ./scripts/preview-ui.sh --check --json
  PREVIEW_PORT=4180 ./scripts/preview-ui.sh
EOF
}

json_escape() {
  local s="$1"
  s="$(printf '%s' "${s}" | LC_ALL=C tr -d '\000-\010\013\014\016-\037')"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\t'/\\t}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/\\r}"
  printf '%s' "${s}"
}

emit_fail() {
  local code="$1"
  local message="$2"
  local exit_code="$3"
  local bundle_bytes="${4:-}"
  local bytes_field=""
  local esc_code esc_path esc_msg
  if [ -n "${bundle_bytes}" ]; then
    bytes_field=",\"bundle_bytes\":${bundle_bytes}"
  fi
  if [ "${JSON_OUTPUT}" = true ]; then
    esc_code="$(json_escape "${code}")"
    esc_path="$(json_escape "${BUNDLE_FILE}")"
    esc_msg="$(json_escape "${message}")"
    printf '{"status":"FAIL","code":"%s","script":"preview-ui.sh","exit_code":%d,"bundle_path":"%s"%s,"max_bytes":%d,"message":"%s"}\n' \
      "${esc_code}" "${exit_code}" "${esc_path}" "${bytes_field}" "${MAX_BYTES}" "${esc_msg}"
  else
    printf 'ERROR [%s]: %s\n' "${code}" "${message}" >&2
  fi
  exit "${exit_code}"
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --check)
        CHECK_ONLY=true
        shift
        ;;
      --json)
        JSON_OUTPUT=true
        shift
        ;;
      -h | --help)
        SHOW_HELP=true
        shift
        ;;
      *)
        UNKNOWN_ARG="${UNKNOWN_ARG:-$1}"
        shift
        ;;
    esac
  done
}

ensure_bundle() {
  if [ -L "${BUNDLE_FILE}" ]; then
    emit_fail "QA-UI-003" "Refusing symlink bundle at ${BUNDLE_FILE} (SEC-PATH-01)" 1
  fi
  if [ ! -f "${BUNDLE_FILE}" ] && [ "${SKIP_BUILD}" != "1" ]; then
    if [ "${JSON_OUTPUT}" != true ]; then
      printf 'Bundle %s missing; building offline via make build...\n' "${BUNDLE_FILE}" >&2
    fi
    if ! "${MAKE_BIN}" -C "${REPO_ROOT}" build >&2; then
      emit_fail "QA-UI-001" "Offline make build failed for ${BUNDLE_FILE}" 1
    fi
  fi
  if [ -L "${BUNDLE_FILE}" ]; then
    emit_fail "QA-UI-003" "Refusing symlink bundle at ${BUNDLE_FILE} (SEC-PATH-01)" 1
  fi
  if [ ! -f "${BUNDLE_FILE}" ]; then
    emit_fail "QA-UI-001" "Bundle missing at ${BUNDLE_FILE} (QA_UI_SKIP_BUILD=${SKIP_BUILD})" 1
  fi
}

measure_and_validate_bundle() {
  BUNDLE_BYTES="$(wc -c <"${BUNDLE_FILE}" | tr -d '[:space:]')"
  if [ "${BUNDLE_BYTES}" -le 0 ] || [ "${BUNDLE_BYTES}" -ge "${MAX_BYTES}" ]; then
    emit_fail "QA-UI-002" "Bundle size ${BUNDLE_BYTES} bytes violates limit (< ${MAX_BYTES} bytes)" 1 "${BUNDLE_BYTES}"
  fi
}

run_preview_server() {
  local bundle_dir bundle_name current_uid current_gid server_js
  bundle_dir="$(cd "$(dirname "${BUNDLE_FILE}")" && pwd)"
  bundle_name="$(basename "${BUNDLE_FILE}")"
  current_uid="$(id -u)"
  current_gid="$(id -g)"
  server_js='const http=require("node:http"),fs=require("node:fs"),file=process.env.QA_UI_BUNDLE_NAME||"studio.html",html=fs.readFileSync("/srv/"+file,"utf8");const hdrs={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Frame-Options":"DENY","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin"};http.createServer((req,res)=>{if(req.url==="/"||req.url==="/studio.html"){res.writeHead(200,hdrs);res.end(html);return;}res.writeHead(404,{"X-Content-Type-Options":"nosniff"});res.end("Not Found");}).listen(4173,"0.0.0.0");'
  printf 'Serving QA-11X Studio standalone preview (read-only) at http://127.0.0.1:%s/studio.html\n' "${PREVIEW_PORT}"
  exec "${DOCKER_BIN}" run --rm --restart=no \
    --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev \
    --cpus=1 \
    --memory=256m \
    --pids-limit=128 \
    --cap-drop=ALL \
    --security-opt=no-new-privileges:true \
    -u "${current_uid}:${current_gid}" \
    -e HOME=/tmp \
    -e "QA_UI_BUNDLE_NAME=${bundle_name}" \
    -p "127.0.0.1:${PREVIEW_PORT}:4173" \
    -v "${bundle_dir}:/srv:ro" \
    -w /srv \
    "${NODE_IMG}" \
    node -e "${server_js}"
}

main() {
  local esc_path
  parse_args "$@"
  if [ "${SHOW_HELP}" = true ]; then
    usage
    exit 0
  fi
  if [ -n "${UNKNOWN_ARG}" ]; then
    emit_fail "QA-CLI-002" "Unknown option: ${UNKNOWN_ARG}" 2
  fi
  if [[ ! "${PREVIEW_PORT}" =~ ^[1-9][0-9]{0,4}$ ]] || [ "${PREVIEW_PORT}" -gt 65535 ]; then
    emit_fail "QA-CLI-002" "Invalid PREVIEW_PORT: ${PREVIEW_PORT} (expected 1..65535)" 2
  fi

  ensure_bundle
  measure_and_validate_bundle

  if [ "${CHECK_ONLY}" = true ]; then
    if [ "${JSON_OUTPUT}" = true ]; then
      esc_path="$(json_escape "${BUNDLE_FILE}")"
      printf '{"status":"PASS","script":"preview-ui.sh","bundle_path":"%s","bundle_bytes":%d,"port":%d,"max_bytes":%d}\n' \
        "${esc_path}" "${BUNDLE_BYTES}" "${PREVIEW_PORT}" "${MAX_BYTES}"
    else
      printf 'OK: %s ready (%s bytes).\n' "${BUNDLE_FILE}" "${BUNDLE_BYTES}"
    fi
    exit 0
  fi

  run_preview_server
}

main "$@"
