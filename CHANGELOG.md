<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog — `qa-11x-ui`

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Bilingual community governance files ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

## [0.1.0] - 2026-12-13

### Added
- **Read-Only SEP-1865 MCP App Server (`src/server/`):**
  - Single model-visible launcher tool `open_qa11x_studio` wired to `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`) and Antigravity `aux_pane` + `global` entrypoints with optional arguments.
  - Four `APP_ONLY` tools (`visibility: ["app"]`): `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, and `app_load_sarif_summary`.
  - Strict `SEC-PATH-01` realpath/symlink containment against `QA11X_WORKSPACE_ROOTS`, `<= 10 MiB` file-read caps, prototype-pollution safe JSON parsing, and `SEC-06` secret/PII redaction.
  - `QA-CLI-TTY-01` interactive TTY anti-hang guard on the CLI/stdio entrypoint.
- **Single-File Vue 3 + TypeScript Studio UI (`src/app/`):**
  - Built with Vite + `vite-plugin-singlefile` (`< 2 MiB`, zero external origins, zero `v-html`).
  - Official `@modelcontextprotocol/ext-apps` lifecycle (`ontoolinput`, `ontoolresult`, `onhostcontextchanged` registered before `connect()`, plus `applyDocumentTheme` & `applyHostStyleVariables`) with clean standalone preview fallback.
  - DevSecOps WCAG 2.1 AA Dark/Light token system (Electric Cyan + `#46b074` Certified Green) and 4 accessible panels: **Gates & Flight Recorder**, **AST Blast-Radius Explorer**, **Session Forensics**, and **SARIF & Hygiene**.
- **Antigravity Plugin & Rule Zero Docker QA:**
  - `.antigravity-plugin/plugin.json` and `.antigravity-plugin/mcp_config.json` for local plugin testing.
  - Pinned non-root `docker-compose.qa.yml` (`network_mode: none`, `cap_drop: [ALL]`), `Makefile`, `scripts/preview-ui.sh`, `scripts/limpieza.sh`, `scripts/actualizar-grafos-graphify.sh`, `lefthook.yml`, and verification-only `.github/workflows/ci.yml`.
  - Trimodal Vitest (`>= 95%` lines/branches) + real MCP stdio protocol tests + Playwright & `@axe-core/playwright` WCAG 2.1 AA E2E verification across Dark and Light themes.
