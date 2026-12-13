<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Hoja de Ruta Viva Maestra (`ROADMAP.es.md`) — `qa-11x-ui`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](ROADMAP.md) · **Español (Espejo 1:1)**

**Proyecto:** `qa-11x-ui` (`tecno-consultores/qa-11x-ui`)  
**Plano de Control del Ecosistema:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Arquitectura:** MCP App `SEP-1865` estrictamente solo-lectura en archivo único Vue 3 + TypeScript (`< 2 MiB`, `1` tool visible al modelo `open_qa11x_studio`, cero activos externos, soberanía `100%` local)  
**Tier Activo y Stacks:** `standard` · `node-backend`, `vue3`

> **POLÍTICA DE HOJA DE RUTA VIVA (Patrón A — Estándar QA-11X):**
> 1. Este archivo registra **únicamente hitos activos (`🚧 En Progreso`) y planificados (`⏳ Pendiente`)** para que mantenedores y agentes IA vean siempre las prioridades vigentes sin ruido histórico de tokens.
> 2. Al alcanzar el `100%` en un hito, resume los entregables bajo `## [Unreleased]` en [`CHANGELOG.es.md`](CHANGELOG.es.md) (y su par canónico `CHANGELOG.md`), y gradúalo fuera de `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Historial Entregado (`v0.1.0`):** Preservado permanentemente en [`CHANGELOG.es.md`](CHANGELOG.es.md), [`TESTING.es.md`](TESTING.es.md), [`SECURITY.es.md`](SECURITY.es.md) y `git log`.

---

## 📊 Hitos Activos y Planificados

| Hito | Alcance y Versión Objetivo | Prioridad, Ola y Dependencias | Estado | Progreso |
| :--- | :--- | :--- | :---: | :---: |
| **Hito 1** | `v0.2.0` — Paridad Forense, Hardening CSP Estricto, Integridad Local y Lab Embebido | P0 · Ola 2 · Deps: `qa-11x` (Ola 1: `diagnose-session` `v1.0.0`) | ⏳ Pendiente | 0% |
| **Hito 2** | `v0.3.0` — AST Paginado N-Hop, Overlay de Boundaries, i18n EN/ES y Vista CI Gate | P1 · Ola 2–3 · Deps: Hito 1, `qa-11x-ci-adapters` `v0.2.0` | ⏳ Pendiente | 0% |
| **Hito 3** | `v1.0.0` — Freeze de Contratos `SEP-1865` v1 y E2E Cross-Repo del Ecosistema | P2 · Ola 3 · Deps: Hito 2, `qa-11x-lab` `E2E-01`/`E2E-02` | ⏳ Pendiente | 0% |

---

## ⏳ Hito 1: `v0.2.0` — Paridad Forense, Hardening CSP Estricto, Integridad Local y Lab Embebido

### Entregables

- [ ] Corregir interoperabilidad de `diagnose-session` en `src/server/readers/forensicsReader.ts` (R3): escanear `.agents/.cache/forensics/case.json` junto a `.agents/artifacts/`, desempaquetar sobres `{ report }` (`schema_version: "1.0.0"`) y mantener retrocompatibilidad con reportes planos legacy.
- [ ] Endurecer CSP en `SEP-1865` y modo standalone: declarar `_meta.ui.csp` vacío explícito (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`) en `RESOURCE_META` (`src/server/studioServer.ts`), añadir `<meta http-equiv="Content-Security-Policy">` de defensa en profundidad en `src/app/studio.html` y ampliar `scripts/verify-ui-hygiene.mjs` para rechazar orígenes externos en `url(...)`, `<img src="http">` y `fetch(` dentro de `dist/app/studio.html`.
- [ ] Verificar la integridad canónica `attestation_sha256` de `pr_verdict_attestation.json` en `src/server/readers/workspaceReader.ts`, señalizando visualmente atestaciones locales manipuladas en modo solo-lectura sin mutar los workspaces observados.
- [ ] Propagar diagnósticos de error redactados cuando las tools MCP devuelvan `isError: true` en `src/app/bridge/studioBridge.ts`, y exponer `app_list_workspaces` (`_meta.ui.visibility: ["app"]`) solo-lectura para cambiar entre los directorios configurados en `QA11X_WORKSPACE_ROOTS`.
- [ ] Alinear `src/server/readers/sarifReader.ts` al perfil único QA-11X SARIF v2.1.0 (R6: `result.properties.severity > result.properties.security-severity > rule.properties > level`, 4 niveles `CRITICAL|HIGH|MEDIUM|LOW`, ignorar `status: "rejected"`), emitir aviso explícito `qaIgnoreScanTruncated` al alcanzar el tope de 400 archivos y añadir caché por `mtime`/tamaño para los lectores AST y SARIF.
- [ ] Reforzar `src/server/security.ts` (`SEC-PATH-01`, `SEC-06`): eliminar ventana TOCTOU de symlinks mediante lecturas con descriptor `O_NOFOLLOW` y rechazar claves JSON duplicadas al parsear.
- [ ] Redactar especificación EARS `APPROVED` (`docs/specs/features/v020-forensics-csp-and-publish.spec.md`), subir `.qa-11x.json` a `tier: "enterprise"` (`"ROADMAP.md": "enabled"`), corregir `6` enlaces obsoletos `github.com/sinfallas/qa-11x-*` → `tecno-consultores/*`, alinear la URL en `.antigravity-plugin/plugin.json` a `https://qa-11x.tecnoconsultores.net/` y sincronizar el bloque unificado de `10` repositorios en `README.{md,es.md}`.
- [ ] Añadir flujo local de publicación en `npmjs` y el MCP Registry oficial (estrictamente local bajo `QA-GIT-GATE-01`, cero auto-publicación en CI): renombrar el paquete a `@sinfallas/qa-11x-ui` con `"publishConfig": { "access": "public" }` y `"mcpName"`, crear `server.json`, añadir `scripts/publicar-mcp.sh` en Docker efímero y conectar `make publish-mcp{,-dry}` + `make publish-mcp-registry{,-dry}` con cobertura BATS en modo dry-run.
- [ ] Implementar el laboratorio embebido offline en `tests/lab/` con `make qa-lab` (`< 60s`, MCP stdio vivo sobre fixtures `:ro` + verificación Zero-Footprint) y `make qa-lab-e2e` separado (Playwright + `@axe-core/playwright` Dark/Light WCAG 2.1 AA).

### Criterios de Salida

- `make qa-all`, `make qa-lab` (`< 60s` offline, `QA_MAX_CONCURRENT_CONTAINERS=1`) y `make qa-lab-e2e` pasan dentro de Docker no-root fijado por `@sha256:`.
- El bundle único `dist/app/studio.html` se mantiene `< 2 MiB` con `0` `v-html`/`.innerHTML`, `0` orígenes externos, `0` violaciones WCAG 2.1 AA (Oscuro/Claro) y `>= 95%` de cobertura de líneas y ramas.
- Solo `1` tool visible al modelo (`open_qa11x_studio`) se expone al LLM; todos los cargadores permanecen con `_meta.ui.visibility: ["app"]`.

---

## ⏳ Hito 2: `v0.3.0` — AST Paginado N-Hop, Overlay de Boundaries, i18n EN/ES y Vista CI Gate

### Entregables

- [ ] Mejorar el Explorador AST Blast-Radius (`astGraphReader.ts`, `astLayout.ts`, `AstExplorerPanel.vue`) con navegación SVG paginada por clúster (`> 250` nodos sin librerías pesadas de grafos), resaltado configurable de impacto 1..N-hop, indicadores de ciclos y overlay de violaciones de capas de `.agents/boundaries.json`.
- [ ] Implementar paridad bilingüe EN/ES guiada por `ctx.locale` del host y la configuración `lang` de `.qa-11x.json` sin introducir sobrecarga externa de i18n en runtime.
- [ ] Mostrar de forma opcional en solo-lectura el resumen de `ci_gate_result.json` (`schema_version: "1.0.0"`, desde `qa-11x-ci-adapters`) dentro del panel Gates & Flight Recorder cuando exista en `.agents/artifacts/`.

### Criterios de Salida

- `dist/app/studio.html` permanece `< 2 MiB` con `0` violaciones WCAG 2.1 AA en modos Oscuro/Claro y EN/ES.
- `make qa-all`, `make qa-lab` (`< 60s`) y `make qa-lab-e2e` pasan con `0` regresiones en R3 y R6.

---

## ⏳ Hito 3: `v1.0.0` — Freeze de Contratos `SEP-1865` v1 y E2E Cross-Repo del Ecosistema

### Entregables

- [ ] Congelar los contratos servidor/app `SEP-1865` v1 (`open_qa11x_studio`, cargadores `visibility: ["app"]`, `ui://qa-11x/studio.html`, `text/html;profile=mcp-app`) y el manifiesto `.antigravity-plugin/plugin.json` con JSON Schemas versionados.
- [ ] Certificar la integración viva solo-lectura por stdio dentro de `qa-11x-lab` `E2E-01` (`golden-chain-offline`) y `E2E-02` (`adversarial-chain-fail-closed`), verificando Zero-Footprint byte a byte sobre todos los workspaces observados `:ro`.

### Criterios de Salida

- `qa-11x-lab` `E2E-01` y `E2E-02` pasan con `QA_MAX_CONCURRENT_CONTAINERS=1` y `0` mutaciones en los repositorios hermanos.
- Versión `v1.0.0` certificada localmente bajo `QA-GIT-GATE-01` (solo `git commit` local; cero auto-`git push` ni CI de despliegue).

---

## 🧪 Diseño del Laboratorio

### Estructura y Perfil de Ejecución

- Embebido en `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs,verify-studio-lab.e2e.mjs}` — **cero repositorio `-lab` separado**.
- **`make qa-lab` (`< 60s`, offline por defecto):** ejecuta `verify-lab.mjs` en `sinfallas/base-node-ionic:26@sha256:...` no-root (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), levantando el servidor MCP stdio real sobre fixtures `:ro` y validando SHA-256 Zero-Footprint antes y después de cada llamada.
- **`make qa-lab-e2e` (perfil Playwright offline separado):** ejecuta `verify-studio-lab.e2e.mjs` en `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` (`--network none`) auditando paridad WCAG 2.1 AA Oscuro/Claro sobre snapshots reales.

### Fixtures Trimodales

- **Virgen:** directorio de workspace vacío que produce estados vacíos honestos en los 4 paneles (`0` fallos, `0` advertencias falsas).
- **Nominal:** `.qa-11x.json` v3 + `session_checkpoint.json` + `certify_state.json` + `pr_verdict_attestation.json` válido + `graphify-out/graph.json` + `.agents/boundaries.json` + `.agents/.cache/forensics/case.json` (`{schema_version: "1.0.0", report}`) + SARIF v2.1.0.
- **Degradado:** JSON malformado, escape de symlink externo (`SEC-PATH-01`), grafo AST `> 250` nodos, `attestation_sha256` alterado, secretos `ghp_`/`Bearer` sin redactar en trazas forenses (`SEC-06`) y supresiones SARIF `status: "rejected"`.

### Mutantes Adversarios y Regresiones

- **Mutantes de Dominio:** intento de escritura sobre montaje `:ro` (Zero-Footprint), fuga de secreto sin redactar (`SEC-06`), sumidero XSS `v-html`/`<script>`, tool MCP extra visible al modelo (`> 1` violando `SEP-1865`), bundle `> 2 MiB` u origen externo, y claves JSON duplicadas.
- **Regresiones Cross-Repo Permanentes:** **R3** (lectura viva MCP stdio de `{report}` en `.agents/.cache/forensics/case.json` con verificación de `_meta.ui.csp` y `attestation_sha256`) y **R6** (precedencia unificada de 4 niveles SARIF y tratamiento de `status: "rejected"`).

---

## 🔗 Contratos de Integración y No-Regresión

### Contratos Consumidos

- **`.qa-11x.json`** (Dueño: `qa-testing-blueprints`, `schemaVersion: 3`): postura de tier, stacks e idioma.
- **`.agents/.cache/{session_checkpoint.json,certify_state.json}` y `.agents/ACTIVE_TASK.md`** (Dueño: `qa-testing-blueprints`, `"1.0"` / `2`): checklist del flight recorder y salud de etapas `BREAKER-42`.
- **`.agents/artifacts/pr_verdict_attestation.json`** (Dueño: `qa-testing-blueprints`, `schema_version: 1`): veredicto, cobertura de diff y verificación canónica `attestation_sha256`.
- **`.agents/.cache/forensics/case.json` y `.agents/artifacts/*diagnose*.json`** (Dueño: `qa-testing-blueprints`, `schema_version: "1.0.0"`): sobre forense `{ report }` (R3).
- **`.agents/{artifacts,.cache/sarif}/*.sarif`** (Dueño: `qa-testing-blueprints`, SARIF `2.1.0`): perfil único de 4 severidades e inventario `qa-11x-ignore` (R6).
- **`graphify-out/graph.json` y `.agents/boundaries.json`** (Dueño: `qa-testing-blueprints`): grafo AST de llamadas y reglas de frontera entre capas.
- **`.agents/artifacts/ci_gate_result.json`** (Dueño: `qa-11x-ci-adapters`, `schema_version: "1.0.0"`): resumen opcional de puerta CI (`v0.3.0`).

### Contratos Producidos

- **Recurso `SEP-1865`:** `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`, archivo único `< 2 MiB`, `_meta.ui.csp` vacío explícito, cero orígenes externos).
- **Lanzador Visible al Modelo (`1` sola tool):** `open_qa11x_studio` (entrypoints `aux_pane` + `global`, texto de respaldo + `structuredContent`).
- **Cargadores Solo-App (`_meta.ui.visibility: ["app"]`):** `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, `app_load_sarif_summary` y `app_list_workspaces` (`v0.2.0`).

### Reglas de Compatibilidad y No-Regresión

- **Estrictamente Solo-Lectura:** cero escrituras en workspaces observados, cero invocación de shell/Docker sobre repos observados y cero montaje de `docker.sock`.
- **Cero Bloat de Tools LLM:** el núcleo `@sinfallas/mcp-qa-11x` permanece congelado en 20 tools canónicas; `qa-11x-ui` expone estrictamente `1` tool visible al modelo (`open_qa11x_studio`).
- **Seguridad e Higiene CLI:** contención `SEC-PATH-01`, redacción `SEC-06`, guardia anti-bloqueo `QA-CLI-TTY-01` y CI solo-verificación `QA-GIT-GATE-01`.

---

## 🚫 Fuera de Alcance / Decisiones de No-Hacer

- **Librerías pesadas de renderizado Canvas/WebGL/D3:** amenazan el tope de `< 2 MiB` del bundle único offline; el SVG paginado accesible cubre workspaces grandes sin sobrecarga.
- **Visor de grafos taint SARIF `codeFlows`/`threadFlows` y diff SARIF contra baseline:** pospuestos post-v1.0 porque los emisores del núcleo producen `0` `codeFlows` actualmente.
- **Operaciones mutantes desde la UI:** ejecutar tests, editar archivos, aplicar parches, invocar Docker o correr `git commit`/`git push` desde el estudio.
- **Activos externos, fuentes remotas, CDNs o peticiones de red salientes:** estrictamente prohibidos por la política CSP default-deny sin red de `SEP-1865`.
