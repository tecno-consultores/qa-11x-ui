#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Builds or refreshes graphify-out/graph.json inside pinned non-root offline Docker

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
GRAPH_IMG="sinfallas/remote-graphify@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c"

mkdir -p "${REPO_ROOT}/graphify-out"

docker run --rm --restart=no --network none \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --memory=2g \
  --cpus=2.0 \
  --pids-limit=256 \
  -u "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -e OLLAMA_BASE_URL= \
  -v "${REPO_ROOT}:/app:ro" \
  -v "${REPO_ROOT}/graphify-out:/app/graphify-out" \
  -w /app \
  "${GRAPH_IMG}" \
  sh -c 'graphify extract . --code-only --allow-dedup-shrink && graphify cluster-only . && rm -rf graphify-out/cache graphify-out/20* graphify-out/.graphify_* graphify-out/.cloud-cta-shown'

echo "✔ [graphify] AST knowledge graph refreshed at graphify-out/graph.json."
