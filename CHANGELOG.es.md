<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Registro de Cambios — `qa-11x-ui`

Todos los cambios relevantes de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Agregado
- Documentos bilingües de gobernanza comunitaria ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) y [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

## [0.1.0] - 2026-12-13

### Agregado
- **Servidor MCP App Solo-Lectura SEP-1865 (`src/server/`):**
  - Única herramienta visible para el modelo `open_qa11x_studio` enlazada a `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`) con entrypoints Antigravity `aux_pane` + `global` y parámetros opcionales.
  - Cuatro herramientas `APP_ONLY` (`visibility: ["app"]`): `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics` y `app_load_sarif_summary`.
  - Contención estricta `SEC-PATH-01` por `realpathSync`/anti-symlink contra `QA11X_WORKSPACE_ROOTS`, límite de lectura `<= 10 MiB`, parseo JSON seguro y redacción `SEC-06` de secretos/PII.
  - Guardia anti-bloqueo interactivo `QA-CLI-TTY-01` en el punto de entrada CLI/stdio.
- **Interfaz Single-File Vue 3 + TypeScript (`src/app/`):**
  - Compilada con Vite + `vite-plugin-singlefile` (`< 2 MiB`, cero orígenes externos, cero `v-html`).
  - Ciclo de vida oficial `@modelcontextprotocol/ext-apps` (`ontoolinput`, `ontoolresult`, `onhostcontextchanged` registrados antes de `connect()`, más `applyDocumentTheme` y `applyHostStyleVariables`) con respaldo standalone limpio.
  - Sistema de tokens DevSecOps WCAG 2.1 AA Dark/Light (Electric Cyan + `#46b074` Certified Green) y 4 paneles accesibles: **Gates & Flight Recorder**, **AST Blast-Radius Explorer**, **Session Forensics** y **SARIF & Hygiene**.
- **Empaquetado de Plugin Antigravity e Infraestructura Docker Rule Zero:**
  - `.antigravity-plugin/plugin.json` y `.antigravity-plugin/mcp_config.json` para pruebas locales.
  - `docker-compose.qa.yml` no-root fijado por digest (`network_mode: none`, `cap_drop: [ALL]`), `Makefile`, `scripts/preview-ui.sh`, `scripts/limpieza.sh`, `scripts/actualizar-grafos-graphify.sh`, `lefthook.yml` y `.github/workflows/ci.yml` de solo verificación.
  - Pruebas trimodales Vitest (`>= 95%` líneas/ramas), verificación real de protocolo MCP `stdio` y suite E2E Playwright + `@axe-core/playwright` WCAG 2.1 AA en tema oscuro y claro.
