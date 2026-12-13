#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
# Ephemeral read-only preview server for dist/app/studio.html (Rule Zero non-root Docker)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BUNDLE_FILE="${REPO_ROOT}/dist/app/studio.html"
PREVIEW_PORT="${PREVIEW_PORT:-4173}"
NODE_IMG="sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9"

if [ ! -f "${BUNDLE_FILE}" ]; then
  echo "Bundle dist/app/studio.html missing; building offline via make build..."
  make -C "${REPO_ROOT}" build
fi

if [ "${1:-}" = "--check" ]; then
  echo "OK: ${BUNDLE_FILE} ready ($(wc -c <"${BUNDLE_FILE}") bytes)."
  exit 0
fi

echo "Serving QA-11X Studio standalone preview (read-only) at http://127.0.0.1:${PREVIEW_PORT}/studio.html"
exec docker run --rm --restart=no \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  -u "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -p "127.0.0.1:${PREVIEW_PORT}:4173" \
  -v "${REPO_ROOT}/dist/app:/srv:ro" \
  -w /srv \
  "${NODE_IMG}" \
  node -e '
const http = require("node:http");
const fs = require("node:fs");
const html = fs.readFileSync("/srv/studio.html", "utf8");
http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/studio.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(html);
    return;
  }
  res.writeHead(404);
  res.end("Not Found");
}).listen(4173, "0.0.0.0");
'
