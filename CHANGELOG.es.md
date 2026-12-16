<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Registro de Cambios — `qa-11x-ui`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](CHANGELOG.md) · **Español (Espejo 1:1)**

Todos los cambios relevantes de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Corregido
- Excluido `.agents/artifacts/mutation_summary.json` (Wave 4 Paso 15 / `M46`) del autodescubrimiento forense `diagnose-session` en `src/server/readers/forensicsReader.ts` (`EXCLUDED_ARTIFACTS`, `I8`), evitando que artefactos de mutación disparen falsas advertencias forenses degradadas (`tests/server/readers.test.ts`).

## [1.0.0] - 2026-12-15

### Agregado
- Esquemas JSON Draft 2020-12 congelados bajo `schemas/`: `sep1865-server-contract.v1.schema.json` (`1` tool visible al modelo `open_qa11x_studio`, `5` cargadores `app_*`, `ui://qa-11x/studio.html`, `text/html;profile=mcp-app`, `_meta.ui.csp` vacío explícito y bundle `< 2 MiB`) y `antigravity-plugin.v1.schema.json`.
- Suite offline de congelación `v1.0.0` (`tests/server/v100-contract-freeze.test.ts`) validando paridad de versión entre `package.json`, `server.json`, `.antigravity-plugin/plugin.json` y los contratos vivos MCP en `InMemoryTransport`.

### Cambiado
- Graduado el Hito 3 (`v1.0.0`) en `package.json`, `server.json`, `.antigravity-plugin/plugin.json`, `studioServer.ts`, `studioBridge.ts`, `messages.ts` y `architecture/qa-11x-ui.calm.json` (`dist/app/studio.html` `589.13 kB < 2 MiB`, `29/29` Vitest `99.17%` Stmts / `95.12%` Branch, `9/9` BATS `100%` `kcov`, `make qa-lab` `0.56s`, Playwright WCAG 2.1 AA `0` violaciones, `publish-mcp-dry` y `publish-mcp-registry-dry` certificados).

## [0.3.0] - 2026-12-14

### Agregado
- **Especificación, Arquitectura y Gobernanza Enterprise de Hitos 1 y 2 (`v0.2.0`–`v0.3.0`):**
  - Especificación funcional EARS aprobada ([`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md)) y modelo de arquitectura FINOS CALM `1.2` válido ([`architecture/qa-11x-ui.calm.json`](architecture/qa-11x-ui.calm.json)).
  - Actualización de `.qa-11x.json` a `tier: "enterprise"` (`schemaVersion: 3`, `"ROADMAP.md": "enabled"`, `roadmapPolicy: "living"`), corrección de `6` enlaces obsoletos de namespace personal a URLs canónicas `tecno-consultores/*`, alineación de la URL de autor en `.antigravity-plugin/plugin.json` a `https://qa-11x.tecnoconsultores.net/` y sincronización de la tabla unificada de `10` repositorios en `README.{md,es.md}`.
  - Documentos bilingües de gobernanza comunitaria ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) y [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).
- **Explorador AST Paginado N-Hop, Overlay de Boundaries, UI Bilingüe EN/ES y Vista CI Gate (`v0.3.0`):**
  - Navegación SVG paginada por clúster (`> 250` nodos acotada a `<= 250`/página, sin librerías pesadas de grafos), resaltado configurable de impacto `1..4`-hop por BFS, detección de ciclos dirigidos Tarjan SCC y overlay de violaciones de `.agents/boundaries.json` (`layers`, `independence`, `forbidden`) en `astAnalysis.ts`, `astGraphReader.ts`, `astLayout.ts` y `AstExplorerPanel.vue`.
  - Paridad bilingüe `EN` / `ES` sin dependencias externas (`src/app/i18n/messages.ts`) guiada por `ctx.locale` del host, `lang` de `.qa-11x.json` y botón explícito `EN | ES`, con `0` violaciones WCAG 2.1 AA en modos Oscuro/Claro y EN/ES.
  - Vista opcional en solo-lectura de `.agents/artifacts/ci_gate_result.json` (`schema_version: "1.0.0"`) en `GatesPanel.vue` y tool `app_list_workspaces` (`_meta.ui.visibility: ["app"]`) con selector de workspace en `StudioApp.vue`, manteniendo estrictamente `1` tool visible al modelo (`open_qa11x_studio`).
- **Flujo Local de Publicación en `npmjs` y MCP Registry (`QA-GIT-GATE-01`):**
  - Paquete con alcance `@sinfallas/qa-11x-ui` (`0.3.0`), `publishConfig.access: "public"`, `mcpName: "io.github.tecno-consultores/qa-11x-ui"`, archivo `server.json` conforme al esquema oficial, publicador efímero en Docker `scripts/publicar-mcp.sh` (`100755`), targets `Makefile` (`publish-mcp{,-dry}`, `publish-mcp-registry{,-dry}`) y cobertura BATS + `kcov` rootless (`>= 95%`, `tests/bats/publicar_mcp.bats`, `make qa-bats`). Las publicaciones reales en `npmjs` y el MCP Registry oficial permanecen como acciones locales manuales del operador.
- **Laboratorio Embebido Offline (`tests/lab/`):**
  - Fixtures trimodales (`virgin`, `nominal`, `degraded`), mutantes adversarios (`tests/lab/mutants/`), `tests/lab/verify-lab.mjs` (`make qa-lab`, `< 60s` sobre MCP stdio real en `:ro` con Zero-Footprint SHA-256 cubriendo `R1`/`R3`/`R6`) y `tests/lab/verify-studio-lab.e2e.mjs` (`make qa-lab-e2e`, Playwright + Axe WCAG 2.1 AA sobre snapshots reales).

### Cambiado
- **Interoperabilidad Forense `R3`, SARIF `R6` y Caché:**
  - Actualización de `src/server/readers/forensicsReader.ts` (`R3`) para escanear `.agents/.cache/forensics/case.json` junto a `.agents/artifacts/` en solo lectura, desempaquetar sobres `{ schema_version: "1.0.0", redact, report }` y `--json` manteniendo fallback plano legacy.
  - Alineación de `src/server/readers/sarifReader.ts` (`R6`) al perfil unificado QA-11X SARIF `2.1.0` de 4 niveles (`result.properties.severity > result.properties["security-severity"] > rule.properties.severity > rule.properties["security-severity"] > result.level > rule.defaultConfiguration.level`, mapeando `INFO -> LOW` e ignorando supresiones `status: "rejected"`), alerta explícita `qaIgnoreScanTruncated` en el tope de `400` archivos y caché acotada por `mtime`/tamaño (`src/server/readers/readerCache.ts`) para lectores AST y SARIF.
  - Propagación de diagnósticos redactados en `src/app/bridge/studioBridge.ts` cuando las tools MCP devuelven `isError: true`.
  - Actualización de banderas offline en `Makefile` (`--offline --trust-lockfile`) y graduación de los Hitos 1 y 2 completados fuera de `ROADMAP.{md,es.md}` (Política de Hoja de Ruta Viva Patrón A).

### Seguridad
- **CSP Estricto `SEP-1865`, Contención `O_NOFOLLOW` e Integridad de Atestaciones:**
  - Declaración explícita de `_meta.ui.csp` vacío (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`) en `src/server/studioServer.ts`, adición de `<meta http-equiv="Content-Security-Policy">` de defensa en profundidad en `src/app/studio.html` y ampliación de `scripts/verify-ui-hygiene.mjs` para rechazar orígenes externos en `url(...)`, `<img src="http">` y `fetch(` dentro de `dist/app/studio.html`.
  - Endurecimiento de `src/server/security.ts` y `src/server/jsonStrict.ts` (`SEC-PATH-01`, `SEC-06`) mediante lecturas por descriptor `O_RDONLY | O_NOFOLLOW` eliminando TOCTOU de symlinks y rechazo estricto de claves JSON duplicadas.
  - Verificación criptográfica canónica `attestation_sha256` (aceptando `manifest_sha256: string | null` según `R1`) y `hmac_sha256` opcional en `src/server/readers/workspaceReader.ts`, señalizando alteraciones en modo solo-lectura.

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
