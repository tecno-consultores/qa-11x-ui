#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Publicación estrictamente local de @sinfallas/qa-11x-ui en npmjs y MCP Registry (Rule Zero, QA-GIT-GATE-01).

LC_ALL=C
set -Eeuo pipefail
shopt -s inherit_errexit 2>/dev/null || true

DOCKER_BIN="${DOCKER_BIN:-docker}"
IMAGE_NAME="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"
MCP_REGISTRY_URL="${MCP_REGISTRY_URL:-https://registry.modelcontextprotocol.io}"
NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmjs.org/}"
MCP_PUBLISHER_VERSION="v1.8.16"
MCP_PUBLISHER_SHA256_AMD64="6e2f799550cf843c6fd3350498d56cc49be3dc0af1e6237eb0e6435c7a9d5c05"
MCP_PUBLISHER_SHA256_ARM64="5a967e51a24389b496f65e02fc9ce6bb187763c1de59e37a8f3018323e295a6a"

DRY_RUN=false
SKIP_TESTS=false
PUBLISH_REGISTRY=false
REGISTRY_ONLY=false
CLI_OTP=""

usage() {
  cat <<'EOF'
Publicador Autónomo Local de @sinfallas/qa-11x-ui (Estándar QA-11X / QA-GIT-GATE-01)
Uso: ./scripts/publicar-mcp.sh [OPCIONES]

Opciones:
  --dry-run        Valida paridad, build, higiene y pnpm pack --dry-run sin publicar
  --skip-tests     Omite pruebas unitarias si ya fueron certificadas
  --registry       Publica también server.json en el MCP Registry oficial
  --registry-only  Valida/publica únicamente server.json en el MCP Registry oficial
  --otp <código>   Código 2FA/OTP de 6 dígitos (o --otp=<código>)
  -h, --help       Muestra esta ayuda
EOF
}

parse_cli_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --dry-run)
        DRY_RUN=true
        shift
        ;;
      --skip-tests)
        SKIP_TESTS=true
        shift
        ;;
      --registry)
        PUBLISH_REGISTRY=true
        shift
        ;;
      --registry-only)
        PUBLISH_REGISTRY=true
        REGISTRY_ONLY=true
        shift
        ;;
      --otp)
        if [[ -z "${2:-}" ]] || [[ "${2:-}" == -* ]]; then
          echo "ERROR: La opción --otp requiere un código de 6 dígitos." >&2
          exit 1
        fi
        CLI_OTP="$2"
        shift 2
        ;;
      --otp=*)
        CLI_OTP="${1#*=}"
        if [[ -z "${CLI_OTP}" ]]; then
          echo "ERROR: La opción --otp requiere un código de 6 dígitos." >&2
          exit 1
        fi
        shift
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        echo "ERROR: Opción no reconocida: $1" >&2
        exit 1
        ;;
    esac
  done
}

check_host_and_ci_guards() {
  local effective_uid="${QA11X_FORCE_EUID:-${EUID}}"
  local dockerenv_file="${QA11X_DOCKERENV_PATH:-/.dockerenv}"
  if [[ "${effective_uid}" -eq 0 ]] && [ ! -f "${dockerenv_file}" ]; then
    echo "ERROR: No ejecute este script como root en el host." >&2
    exit 1
  fi
  if [ "${DRY_RUN}" = false ] && { [ "${CI:-}" = "true" ] || [ "${GITHUB_ACTIONS:-}" = "true" ]; }; then
    echo "ERROR [QA-GIT-GATE-01]: La publicación en vivo está prohibida en runners CI." >&2
    exit 1
  fi
}

read_dotenv_value() {
  local key="$1"
  local env_path="$2"
  local raw_line raw_val
  raw_line="$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "${env_path}" | head -n 1 || true)"
  if [ -z "${raw_line}" ]; then
    return 0
  fi
  raw_val="${raw_line#*=}"
  raw_val="${raw_val%\"}"
  raw_val="${raw_val#\"}"
  raw_val="${raw_val%\'}"
  raw_val="${raw_val#\'}"
  printf '%s' "${raw_val}"
}

load_local_env() {
  local env_file="${REPO_ROOT}/.env"
  local env_perms token_val gh_val
  if [ ! -f "${env_file}" ]; then
    return 0
  fi
  env_perms="$(stat -c "%a" "${env_file}" 2>/dev/null || echo "600")"
  if [ "${env_perms}" != "600" ]; then
    chmod 600 "${env_file}"
  fi
  token_val="$(read_dotenv_value 'NPM_TOKEN' "${env_file}")"
  if [ -z "${NPM_TOKEN:-}" ] && [ -n "${token_val}" ]; then
    NPM_TOKEN="${token_val}"
  fi
  gh_val="$(read_dotenv_value 'MCP_GITHUB_TOKEN' "${env_file}")"
  if [ -z "${MCP_GITHUB_TOKEN:-}" ] && [ -n "${gh_val}" ]; then
    MCP_GITHUB_TOKEN="${gh_val}"
  fi
}

validate_live_credentials() {
  if [ "${DRY_RUN}" = true ] || [ "${REGISTRY_ONLY}" = true ]; then
    return 0
  fi
  if [ -z "${NPM_TOKEN:-}" ] || [[ "${NPM_TOKEN}" == *"placeholder"* ]] || [[ "${NPM_TOKEN}" =~ ^npm_[xX]+$ ]]; then
    echo "ERROR: Variable NPM_TOKEN ausente o con valor de ejemplo. Use --dry-run o configure .env." >&2
    exit 1
  fi
}

resolve_publisher_asset() {
  local arch="${MCP_PUBLISHER_ARCH:-$(uname -m)}"
  case "${arch}" in
    x86_64 | amd64)
      MCP_PUB_URL="https://github.com/modelcontextprotocol/registry/releases/download/${MCP_PUBLISHER_VERSION}/mcp-publisher_linux_amd64.tar.gz"
      MCP_PUB_SHA="${MCP_PUBLISHER_SHA256_AMD64}"
      ;;
    aarch64 | arm64)
      MCP_PUB_URL="https://github.com/modelcontextprotocol/registry/releases/download/${MCP_PUBLISHER_VERSION}/mcp-publisher_linux_arm64.tar.gz"
      MCP_PUB_SHA="${MCP_PUBLISHER_SHA256_ARM64}"
      ;;
    *)
      echo "ERROR [MCP Registry]: Arquitectura no soportada: ${arch}" >&2
      exit 1
      ;;
  esac
}

run_node_offline() {
  "${DOCKER_BIN}" run --rm --restart=no --network none \
    --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${CURRENT_UID}:${CURRENT_GID}" \
    -e HOME=/tmp \
    -e PNPM_HOME=/tmp/pnpm \
    -e pnpm_config_store_dir=/tmp/.pnpm-store \
    -e pnpm_config_manage_package_manager_versions=false \
    -e pnpm_config_verify_deps_before_run=false \
    -v "${REPO_ROOT}:/app" \
    -w /app \
    "${IMAGE_NAME}" "$@"
}

validate_package_and_registry_metadata() {
  if [ ! -f "${REPO_ROOT}/package.json" ] || [ ! -f "${REPO_ROOT}/server.json" ]; then
    echo "ERROR: Faltan package.json o server.json en ${REPO_ROOT}." >&2
    exit 1
  fi
  run_node_offline node -e 'const fs=require("node:fs"),a=require("node:assert/strict"),p=JSON.parse(fs.readFileSync("package.json","utf8")),s=JSON.parse(fs.readFileSync("server.json","utf8")),g=JSON.parse(fs.readFileSync(".antigravity-plugin/plugin.json","utf8"));a.equal(p.name,"@sinfallas/qa-11x-ui");a.equal(p.publishConfig?.access,"public");a.equal(p.mcpName,"io.github.tecno-consultores/qa-11x-ui");a.equal(s.name,p.mcpName);a.equal(s.version,p.version);a.equal(g.version,p.version);a.equal(s.packages?.[0]?.identifier,p.name);a.equal(s.packages?.[0]?.version,p.version);a.equal(s.packages?.[0]?.transport?.type,"stdio");process.stdout.write("✔ [Metadata] Paridad verificada: "+p.name+"@"+p.version+" -> "+s.name+"\n");'
}

run_registry_workflow() {
  resolve_publisher_asset
  if [ "${DRY_RUN}" = true ]; then
    echo "✔ [MCP Registry] Dry-run offline certificado (${MCP_PUBLISHER_VERSION}, sha256=${MCP_PUB_SHA:0:12}..., target=${MCP_REGISTRY_URL})."
    return 0
  fi
  local auth_env=()
  local auth_mode="github"
  if [ -n "${MCP_GITHUB_TOKEN:-}" ]; then
    auth_mode="github-token"
    export MCP_GITHUB_TOKEN
    auth_env+=(-e MCP_GITHUB_TOKEN)
  fi
  # shellcheck disable=SC2016
  "${DOCKER_BIN}" run --rm --restart=no --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${CURRENT_UID}:${CURRENT_GID}" -e HOME=/tmp \
    -e MCP_PUB_URL="${MCP_PUB_URL}" -e MCP_PUB_SHA="${MCP_PUB_SHA}" \
    -e MCP_AUTH="${auth_mode}" \
    ${auth_env[@]+"${auth_env[@]}"} \
    -v "${REPO_ROOT}/server.json:/app/server.json:ro" -w /app "${IMAGE_NAME}" \
    sh -c 'set -eu; curl -fsSL --connect-timeout 15 --max-time 60 "$MCP_PUB_URL" -o /tmp/m.tgz; printf "%s  /tmp/m.tgz\n" "$MCP_PUB_SHA" | sha256sum -c - >/dev/null; tar -xzf /tmp/m.tgz -C /tmp mcp-publisher; /tmp/mcp-publisher validate /app/server.json; if [ "$MCP_AUTH" = github-token ]; then /tmp/mcp-publisher login github --token "$MCP_GITHUB_TOKEN"; else /tmp/mcp-publisher login github; fi; /tmp/mcp-publisher publish /app/server.json'
}

verify_pack_dry_run() {
  local pack_out
  pack_out="$(run_node_offline pnpm pack --dry-run 2>&1)"
  if printf '%s\n' "${pack_out}" | grep -qE '(^|[[:space:]])(src/|.*\.map$)'; then
    echo "ERROR [Pre-Pack]: Archivos src/ o *.map expuestos en pnpm pack --dry-run." >&2
    exit 1
  fi
  echo "✔ [Pre-Pack] pnpm pack --dry-run limpio (sin src/ ni *.map)."
}

run_npm_live_publish() {
  export NPM_TOKEN
  export NPM_OTP="${CLI_OTP:-${NPM_OTP:-}}"
  export NPM_REGISTRY
  # shellcheck disable=SC2016
  "${DOCKER_BIN}" run --rm --restart=no --cap-drop=ALL --security-opt=no-new-privileges:true \
    -u "${CURRENT_UID}:${CURRENT_GID}" \
    -e HOME=/tmp -e NPM_TOKEN -e NPM_OTP -e NPM_REGISTRY \
    -e pnpm_config_manage_package_manager_versions=false \
    -e pnpm_config_verify_deps_before_run=false \
    -v "${REPO_ROOT}:/app" -w /app "${IMAGE_NAME}" \
    sh -c 'set -eu; umask 077; reg_host="${NPM_REGISTRY#https://}"; reg_host="${reg_host#http://}"; printf "//%s:_authToken=%s\n" "${reg_host%/}/" "$NPM_TOKEN" >/tmp/.npmrc; if [ -n "${NPM_OTP:-}" ]; then pnpm publish --access public --no-git-checks --userconfig=/tmp/.npmrc --otp="$NPM_OTP"; else pnpm publish --access public --no-git-checks --userconfig=/tmp/.npmrc; fi; rm -f /tmp/.npmrc'
}

main() {
  parse_cli_args "$@"
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  REPO_ROOT="${QA11X_REPO_ROOT:-$(cd "${SCRIPT_DIR}/.." && pwd)}"
  CURRENT_UID="$(id -u)"
  CURRENT_GID="$(id -g)"

  check_host_and_ci_guards
  load_local_env
  validate_live_credentials
  validate_package_and_registry_metadata

  if [ "${REGISTRY_ONLY}" = true ]; then
    run_registry_workflow
    exit 0
  fi

  if [ "${SKIP_TESTS}" = false ]; then
    run_node_offline bash -c 'pnpm --silent run build && pnpm --silent run lint && pnpm --silent run typecheck && pnpm --silent run check:hygiene && pnpm --silent run test:unit'
  fi

  verify_pack_dry_run

  if [ "${DRY_RUN}" = true ]; then
    if [ "${PUBLISH_REGISTRY}" = true ]; then
      run_registry_workflow
    fi
    echo "✔ [Dry-Run] Simulación local completada sin publicar (QA-GIT-GATE-01)."
    exit 0
  fi

  run_npm_live_publish
  if [ "${PUBLISH_REGISTRY}" = true ]; then
    run_registry_workflow
  fi
}

main "$@"
