<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Hoja de Ruta Viva Maestra (`ROADMAP.es.md`) — `qa-11x-ui`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](ROADMAP.md) · **Español (Espejo 1:1)**

**Proyecto:** `qa-11x-ui` (`tecno-consultores/qa-11x-ui`)  
**Plano de Control del Ecosistema:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Arquitectura:** MCP App `SEP-1865` estrictamente solo-lectura en archivo único Vue 3 + TypeScript (`< 2 MiB`, `1` tool visible al modelo `open_qa11x_studio`, cero activos externos, soberanía `100%` local)  
**Tier Activo y Stacks:** `enterprise` · `node-backend`, `vue3`

> **POLÍTICA DE HOJA DE RUTA VIVA (Patrón A — Estándar QA-11X):**
> 1. Este archivo registra **únicamente hitos activos (`🚧 En Progreso`) y planificados (`⏳ Pendiente`)** para que mantenedores y agentes IA vean siempre las prioridades vigentes sin ruido histórico de tokens.
> 2. Al alcanzar el `100%` en un hito, resume los entregables bajo `## [Unreleased]` en [`CHANGELOG.es.md`](CHANGELOG.es.md) (y su par canónico `CHANGELOG.md`), y gradúalo fuera de `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Historial Entregado (`v0.1.0–v1.2.0`):** Preservado permanentemente en [`CHANGELOG.es.md`](CHANGELOG.es.md), [`TESTING.es.md`](TESTING.es.md), [`SECURITY.es.md`](SECURITY.es.md), [`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md), [`docs/specs/features/v110-baseline-mutation-cosign.spec.md`](docs/specs/features/v110-baseline-mutation-cosign.spec.md), [`docs/specs/features/v120-doctor-and-upgrade.spec.md`](docs/specs/features/v120-doctor-and-upgrade.spec.md) y `git log`.

---

## 📊 Hitos Activos y Planificados

| Hito | Alcance y Versión Objetivo | Prioridad, Ola y Dependencias | Estado | Progreso |
| :--- | :--- | :--- | :---: | :---: |
| **Backlog Post-`v1.2.0`** | `v1.3.0+` — Vistas Visuales Opcionales y Mantenimiento Aditivo | P3 · Opcional · Cero cambios con ruptura en `SEP-1865` v1 | ⏳ Pendiente | 0% |

---

## ⏳ Backlog Post-`v1.2.0` (Opcional / Pospuesto)

- [ ] Evaluar vista opcional de flujos `codeFlows`/`threadFlows` únicamente si los emisores del núcleo producen grafos de taint, manteniendo el bundle único `< 2 MiB` y `1` tool visible al modelo (`open_qa11x_studio`).
- [ ] Seguir futuras extensiones de tema/idioma del host `SEP-1865` de forma estrictamente aditiva dentro de `schemas/sep1865-server-contract.v1.schema.json`.

---

## 🧪 Diseño del Laboratorio

### Estructura y Perfil de Ejecución

- Embebido en `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs,verify-studio-lab.e2e.mjs}` — **cero repositorio `-lab` separado**.
- **`make qa-lab` (`< 60s`, offline por defecto):** ejecuta `verify-lab.mjs` en `sinfallas/base-node-ionic:26@sha256:...` no-root (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), levantando el servidor MCP stdio real sobre fixtures `:ro` y validando SHA-256 Zero-Footprint antes y después de cada llamada.
- **`make qa-lab-e2e` (perfil Playwright offline separado):** ejecuta `verify-studio-lab.e2e.mjs` en `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` (`--network none`, `shm_size: "1gb"`) auditando paridad WCAG 2.1 AA Oscuro/Claro y EN/ES sobre snapshots reales.

### Guardias Permanentes de Regresión Cross-Repo

- **R1:** Verificación canónica `attestation_sha256` aceptando `manifest_sha256: string | null`.
- **R3:** Lectura viva MCP stdio de `{ schema_version: "1.0.0", redact, report }` dentro de `.agents/.cache/forensics/case.json` con `_meta.ui.csp` vacío explícito.
- **R6:** Precedencia unificada de 4 niveles SARIF `2.1.0` (`CRITICAL | HIGH | MEDIUM | LOW`, `INFO -> LOW`) ignorando supresiones `status: "rejected"`.

---

## 🔗 Contratos de Integración y No-Regresión

### Contratos Consumidos

- **`.qa-11x.json`** (Dueño: `qa-testing-blueprints`, `schemaVersion: 3`): postura de tier, stacks e idioma.
- **`.agents/.cache/{session_checkpoint.json,certify_state.json}` y `.agents/ACTIVE_TASK.md`** (Dueño: `qa-testing-blueprints`, `"1.0"` / `2`): checklist del flight recorder y salud de etapas `BREAKER-42`.
- **`.agents/artifacts/pr_verdict_attestation.json`** (Dueño: `qa-testing-blueprints`, `schema_version: 1`): veredicto, cobertura de diff y verificación canónica `attestation_sha256` (`R1`).
- **`.agents/.cache/forensics/case.json` y `.agents/artifacts/*diagnose*.json`** (Dueño: `qa-testing-blueprints`, `schema_version: "1.0.0"`): sobre forense `{ report }` (`R3`).
- **`.agents/{artifacts,.cache/sarif}/*.sarif`** (Dueño: `qa-testing-blueprints`, SARIF `2.1.0`): perfil único de 4 severidades e inventario `qa-11x-ignore` (`R6`).
- **`graphify-out/graph.json` y `.agents/boundaries.json`** (Dueño: `qa-testing-blueprints`): grafo AST de llamadas y reglas de frontera entre capas.
- **`.agents/artifacts/ci_gate_result.json`** (Dueño: `qa-11x-ci-adapters`, `schema_version: "1.0.0"`): resumen opcional de puerta CI (incl. `mutation_msi_pct`/`mutation_mode` aditivos).
- **`.agents/sarif-baseline.json`**, **`.agents/.cache/mutation_summary.json`** y **`.agents/artifacts/pr_verdict_attestation.json.cosign.bundle`** (Dueño: `qa-testing-blueprints`, `schema_version: "1.0"` / Sigstore v0.3): artefactos opcionales solo-lectura de Waves 4–5 para baseline SARIF, mutación AST y sidecar Cosign (`I1`, `I8`).

### Contratos Producidos

- **Recurso `SEP-1865`:** `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`, archivo único `< 2 MiB`, `_meta.ui.csp` vacío explícito, cero orígenes externos).
- **Lanzador Visible al Modelo (`1` sola tool):** `open_qa11x_studio` (entrypoints `aux_pane` + `global`, texto de respaldo + `structuredContent`).
- **Cargadores Solo-App (`_meta.ui.visibility: ["app"]`):** `app_list_workspaces`, `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics` y `app_load_sarif_summary`.

---

## 🚫 Fuera de Alcance / Decisiones de No-Hacer

- **Librerías pesadas de renderizado Canvas/WebGL/D3:** amenazan el tope de `< 2 MiB` del bundle único offline; el SVG paginado accesible cubre workspaces grandes sin sobrecarga.
- **Visor de grafos taint SARIF `codeFlows`/`threadFlows`:** pospuesto porque los emisores del núcleo producen `0` `codeFlows` actualmente.
- **Operaciones mutantes desde la UI:** ejecutar tests, editar archivos, aplicar parches, invocar Docker o correr `git commit`/`git push` desde el estudio.
- **Activos externos, fuentes remotas, CDNs o peticiones de red salientes:** estrictamente prohibidos por la política CSP default-deny sin red de `SEP-1865`.
