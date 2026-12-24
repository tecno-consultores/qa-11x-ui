<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Registro de Cambios — `qa-11x-ui`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](CHANGELOG.md) · **Español (Espejo 1:1)**

Todos los cambios relevantes de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

## [1.3.0] - 2026-12-24

### Agregado
- **Visor Accesible de `codeFlows`/`threadFlows` SARIF (`SPEC-UI-V130-SARIF-CODEFLOWS`, `REQ-001..REQ-003`):**
  - Se ampliaron `src/shared/contracts.ts` (`SarifCodeFlow`, `SarifCodeFlowStep`) y `src/server/readers/sarifReader.ts` para extraer `codeFlows`/`threadFlows` acotados (`<= 5` flujos, `<= 32` pasos), validados con `SEC-PATH-01` y redactados (`SEC-06`), manteniendo el rechazo `I4/SEC-06` ante cualquier `snippet`/`contextRegion`/`contents`/`rendered` incrustado.
  - Se añadió un desplegable nativo accesible `<details>`/`<summary>` + `<ol>` en `src/app/components/SarifPanel.vue` con i18n EN/ES (`src/app/i18n/messages.ts`) y tokens WCAG 2.1 AA Oscuro/Claro (`src/app/styles/tokens.css`), cero sumideros HTML crudos, cero dependencias externas y contrato `SEP-1865` congelado intacto (`< 2 MiB`, `1` tool modelo, `5` cargadores `app_*`).
  - Se co-evolucionaron `tests/server/readers.test.ts`, `tests/app/studio-ui.test.ts`, `src/app/bridge/standaloneSnapshot.ts` y `e2e/studio.e2e.mjs` (Playwright + Axe WCAG 2.1 AA sobre `codeFlows` expandidos).

## [1.2.0] - 2026-12-23

### Agregado
- **Comprobación de Actualizaciones `doctor --live` Anti-SSRF y CLI `upgrade` Segura de `_npx` (`SPEC-UI-V120-DOCTOR-AND-UPGRADE`, `REQ-001..REQ-004`):**
  - Se añadieron `src/server/cli/ipGuard.ts`, `src/server/cli/npmRegistryFetch.ts`, `src/server/cli/doctorCommand.ts`, `src/server/cli/upgradeCommand.ts` y `src/server/cli/cliRouter.ts` conectados en `src/server/index.ts`, manteniendo el servidor MCP `stdio` y el bundle único `studio.html` (`593.03 kB < 2 MiB`, `_meta.ui.csp` vacío, `1` tool modelo, `5` cargadores `app_*`) `100%` offline y con cero tráfico saliente.
  - `qa-11x-ui doctor` valida contención del bundle y rutas permitidas en modo offline por defecto (`update_check.status: "skipped_offline"`); `qa-11x-ui doctor --live` ejecuta un único `GET https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` protegido por validación DNS IPv4/IPv6 de IP pública, conexión TLS fijada por IP con SNI, tope streaming `<= 64 KiB`, timeout `<= 5000ms`, `<= 1` redirect en lista blanca limpiando cabeceras sensibles, parseo JSON sin claves duplicadas, comparación SemVer numérica estricta, respeto de `--offline`/`QA_OFFLINE=1` y degradación fail-open redactada (`<= 200` caracteres).
  - `qa-11x-ui upgrade [--dry-run] [--json]` purga de forma segura las entradas verificadas de `@sinfallas/qa-11x-ui` bajo `~/.npm/_npx` con rechazo de symlinks `SEC-PATH-01`, cero subprocesos, cero escrituras sobre workspaces observados y avisos de recarga del MCP en el IDE y actualización de `.antigravity-plugin`.
  - Co-evolución de `tests/server/doctorUpdateCheck.test.ts`, `tests/server/upgradeCli.test.ts` y `tests/server/mcp-stdio.test.ts` (`51/51` Vitest, `99.06%` Stmts / `95.53%` Branch / `99.26%` Funcs / `99.11%` Lines; `qa-lab` `5/5` en `1.96s` Zero-Footprint; Playwright+Axe `0` violaciones; STIG/OWASP `0` hallazgos; Graphify AST `1312` nodos / `2597` aristas).

## [1.1.2] - 2026-12-22

### Seguridad, E2E y Laboratorio (Remediación Auditoría 2026-12-22)
- **CSP SHA-256 Estricto y Endurecimiento (`CON-12`):** Sustituido `'unsafe-inline'` por hashes SHA-256 en el hook `closeBundle` de Vite, migrados estilos en línea a `tokens.css`, aplicado `MAX_JSON_DEPTH = 128` en `jsonStrict.ts`, redacción JSON/comillas simples en `security.ts`, contención de `appHtmlPath`/`QA11X_UI_APP_HTML` en `studioServer.ts` y endurecido `scripts/preview-ui.sh` (`QA-UI-003` symlinks, cabeceras OSHP, `--read-only`).
- **E2E, L08 y `QA-LAB-11X-STD` (`CON-03`, `CON-07`, `Decisión A4`):** Ampliado Playwright E2E a 3 viewports (`375/768/1440px`) + prueba SEP-1865 host-iframe real en `127.0.0.1`, añadidos `tests/bats/scripts_ops.bats`, `lighthouserc.cjs`, `.agents/boundaries.json`, alcance Stryker ampliado, migrado grafo nominal de fixture a `graph.fixture.json` (solo en `/tmp`) y añadido laboratorio `QA-LAB-11X-STD` de 5 escenarios (`tests/lab/run-lab.mjs --json`).

## [1.1.1] - 2026-12-18

### Agregado
- **Estabilización Ola 5.5 (`v1.2.1`, `C-02`, `C-03`, `H-06`, `M-05`, `M-06`, `M-07`, `M-08`):**
  - Reforzadas reglas de secretos no ocultables en baseline y precedencia `R6` en `sarifBaseline.ts`/`sarifReader.ts` (`C-03`), verificación SHA-256 real sobre sidecars Cosign (`C-02`), redacción `SEC-06`/`I4` (`H-06`) y alineación del esquema `mutation-summary` eliminando `"skipped"` (`M-06`).
  - Activadas pruebas de mutación L08 con Stryker (`stryker.conf.json`, `qa-mutation` con shim `/proc` `ps`, **`MSI=84.45%`** en `sarifBaseline.ts`, `sarifReader.ts`, `workspaceWave5.ts`), actualizado `architecture/qa-11x-ui.calm.json` a `QA-11X v3.23` y endurecido `scripts/preview-ui.sh` (`--help`, `--check`, `--json`, `< 2 MiB`) con `tests/bats/preview_ui.bats` (`36/36` Vitest `99.27%/95.84%`, `17/17` BATS `100.00%` kcov, `qa-lab` `0.83s`, `593.10 kB < 2 MiB`, Graphify AST `1,121` nodos / `0` violaciones).
- **Mandato #5 — Economía Estricta de Tokens para Agentes IA (`QA-AI-TOKEN-ECON-01`, `tests/lab/verify-lab.mjs`):**
  - Blindados en vivo `tools/list` MCP (`<= 4096 B`, `<= 160c` por tool, `<= 80c` por parámetro) y presupuestos de docs IA (`llms.txt <= 4096 B`, `AGENTS.md <= 8192 B`) mediante aserciones automáticas offline en `tests/lab/verify-lab.mjs`.

## [1.1.0] - 2026-12-16

### Agregado
- **Particionado Solo-Lectura de Baseline SARIF (`SPEC-UI-V110 REQ-001`):** Se añadió `src/server/readers/sarifBaseline.ts` y se extendió `src/server/readers/sarifReader.ts` para leer `.agents/sarif-baseline.json` (`schema_version: "1.0"`) bajo contención `O_NOFOLLOW` `SEC-PATH-01` con rechazo de claves duplicadas, particionando hallazgos SARIF `2.1.0` por `partialFingerprints.primaryLocationLineHash` en `activeCount`, `baselinedCount`, `expiredCount` y `forbiddenCount` (`CRITICAL`/`SEC-03`/`04`/`06`/`10`) con píldoras bilingües EN/ES en `SarifPanel.vue`.
- **Insignias Solo-Lectura de Mutación AST y Sidecar Cosign (`SPEC-UI-V110 REQ-002`):** Se añadió `src/server/readers/workspaceWave5.ts` y se extendió `src/server/readers/workspaceReader.ts` para leer `.agents/.cache/mutation_summary.json` (`I8`) y validar sobres JSON detached `.agents/artifacts/pr_verdict_attestation.json.cosign.bundle` (`I1`, `0` subprocesos, `0` red, `ATTESTATION_SEAL_KEYS` intacto), además de campos opcionales de mutación en `ci_gate_result.json`, renderizados en `GatesPanel.vue`.
- **Cobertura de Regresión y Lab Wave 5 (`REQ-003`, `REQ-004`):** Co-evolución de Vitest (`33/33`, `99.23%` Stmts / `95.45%` Branch / `100%` Funcs / `99.21%` Lines), BATS + `kcov` rootless (`9/9`, `100.00%`), lab embebido `:ro` sobre MCP stdio real (`tests/lab/verify-lab.mjs` `0.70s` Zero-Footprint), Playwright + Axe WCAG 2.1 AA (`e2e/studio.e2e.mjs` y `tests/lab/verify-studio-lab.e2e.mjs`, `0` violaciones en Oscuro/Claro y EN/ES) y grafo Graphify AST actualizado (`graphify-out/graph.json`, `1036` nodos / `1994` aristas).

### Cambiado
- Actualización de `@sinfallas/qa-11x-ui` a `1.1.0` en `package.json`, `server.json`, `.antigravity-plugin/plugin.json`, `studioServer.ts`, `studioBridge.ts`, `messages.ts` y `architecture/qa-11x-ui.calm.json`, preservando `100%` el contrato `SEP-1865` congelado (`1` tool visible al modelo, `5` cargadores `app_*`, `4` pestañas, `_meta.ui.csp` vacío, `0` `v-html`, bundle único `dist/app/studio.html` `593.10 kB < 2 MiB`).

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
