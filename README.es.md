<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-ui` (`@sinfallas/qa-11x-ui`)

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](README.md) · **Español (Espejo 1:1)** · 📚 **[Documentación Completa (`docs-11x`)](https://docs-11x.tecnoconsultores.net/es/qa-11x/repos/qa-11x-ui/)**

[![Licencia: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![MCP Apps SEP-1865](https://img.shields.io/badge/Spec-MCP_Apps_SEP--1865-22d3ee.svg)](https://github.com/modelcontextprotocol/ext-apps)
[![UI Solo-Lectura](https://img.shields.io/badge/Mode-Read--Only_UI-0ea5e9.svg)](#garantías-de-seguridad-y-cero-mutación)
[![Ecosistema QA-11X](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x-ecosystem)

**MCP App interactiva de solo lectura (`SEP-1865`) y estudio visual independiente para el ecosistema [QA-11X](https://github.com/tecno-consultores/qa-11x).**

`qa-11x-ui` transforma los artefactos JSON estructurados emitidos por `@sinfallas/mcp-qa-11x` y `qa-11x-ci-adapters` en una interfaz interactiva en panel lateral, barra lateral o vista embebida dentro de Antigravity e IDEs compatibles con MCP Apps — **sin agregar una sola herramienta adicional al servidor central de 20 herramientas `@sinfallas/mcp-qa-11x`** y sin duplicar motores de auditoría.

---

## Vistas Visuales (4 Paneles de Solo Lectura)

1. **Gates & Flight Recorder:** Vista en vivo de `certify_state.json`, lista atómica de `.agents/.cache/session_checkpoint.json` / `ACTIVE_TASK.md`, estado de `BREAKER-42`, verificación criptográfica canónica `attestation_sha256` sobre `pr_verdict_attestation.json` (aceptando `manifest_sha256: string | null` según `R1`, alertando alteraciones en solo lectura) y vista opcional de `.agents/artifacts/ci_gate_result.json` (`schema_version: "1.0.0"`).
2. **AST Blast-Radius Explorer:** Visor SVG accesible por teclado sobre `graphify-out/graph.json` con navegación paginada por clúster (`> 250` nodos acotado a `<= 250`/página, sin librerías pesadas de grafos), resaltado configurable de impacto `1..4`-hop, detección de ciclos Tarjan SCC, overlay de violaciones de `.agents/boundaries.json`, zoom `[0.35, 2.5]` y envío de foco al chat.
3. **Session Forensics (`diagnose-session` `R3`):** Descubre `.agents/.cache/forensics/case.json` junto a `.agents/artifacts/`, desempaquetando sobres `{ schema_version: "1.0.0", redact, report }` y `--json` con retrocompatibilidad para reportes planos legacy, mostrando timeline de skills, top tools, tokens y hallazgos filtrables.
4. **SARIF & Hygiene (`R6`):** Desglose unificado de 4 severidades (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`, mapeando `INFO -> LOW`, precedencia exacta `R6`, ignorando supresiones `status: "rejected"`), inventario `qa-11x-ignore` con aviso explícito `qaIgnoreScanTruncated` en el tope de `400` archivos y caché por `mtime`/tamaño.

---

## Arquitectura (`SEP-1865` Single-File MCP App)

```text
Antigravity / Host MCP Apps (Panel lateral, Barra lateral o Inline)
   │  JSON-RPC sobre postMessage (@modelcontextprotocol/ext-apps)
   ▼
ui://qa-11x/studio.html  (Bundle Vite < 2 MiB, _meta.ui.csp vacío explícito, 0 activos externos)
   │  5 tools app-only (visibility: ["app"] — invisibles para el presupuesto del LLM)
   ▼
Servidor MCP @sinfallas/qa-11x-ui (stdio, Node 24+ TypeScript, estrictamente solo-lectura, O_NOFOLLOW)
   ├── .qa-11x.json, session_checkpoint.json y certify_state.json
   ├── .agents/artifacts/pr_verdict_attestation.json (SHA-256 verificado) y ci_gate_result.json
   ├── graphify-out/graph.json y .agents/boundaries.json
   ├── .agents/{artifacts,.cache/sarif}/*.sarif
   └── .agents/.cache/forensics/case.json y .agents/artifacts/*diagnose*.json
```

- **Cero contaminación al LLM:** Expone estrictamente `1` lanzador visible al modelo (`open_qa11x_studio`, conectado a los entrypoints `aux_pane` + `global`); las `5` tools de lectura (`app_list_workspaces`, `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, `app_load_sarif_summary`) declaran `_meta.ui.visibility: ["app"]`.
- **Tema del host automático, Bilingüe EN/ES y WCAG 2.1 AA:** Se adapta en vivo a las variables `dark` / `light` del host (`applyDocumentTheme` y `applyHostStyleVariables`) y a `ctx.locale` / `.qa-11x.json` `lang`, con selectores manuales `Dark | Light` y `EN | ES` y cero librerías externas de i18n o fuentes.
- **Arquitectura FINOS CALM y Especificación EARS Aprobada:** [`architecture/qa-11x-ui.calm.json`](architecture/qa-11x-ui.calm.json) · [`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md).

---

## Garantías de Seguridad y Cero Mutación

- **Estrictamente solo-lectura:** Jamás modifica archivos del proyecto observado, jamás ejecuta comandos/Docker contra repos observados, jamás corre `git push` automático y jamás monta `/var/run/docker.sock`.
- **Contención estricta de rutas (`SEC-PATH-01`):** Elimina TOCTOU de symlinks con lecturas por descriptor `O_RDONLY | O_NOFOLLOW`, confina accesos a `QA11X_WORKSPACE_ROOTS` y rechaza claves JSON duplicadas.
- **CSP estricta y redacción (`SEC-06`):** `_meta.ui.csp` vacío explícito (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`), `<meta http-equiv="Content-Security-Policy">` de defensa en profundidad, cero `v-html`/`.innerHTML`, cero orígenes externos y redacción de secretos/PII en datos y diagnósticos `isError: true`.
- **Soberanía local (`QA-GIT-GATE-01`):** CI en GitHub Actions estrictamente de verificación (`contents: read`, `persist-credentials: false`, acciones SHA-40); publicación local en `npmjs` y MCP Registry únicamente mediante `scripts/publicar-mcp.sh` (`100755`).

---

## Inicio Rápido (100% Docker, Rule Zero)

```bash
# Compilar bundle single-file + servidor MCP stdio offline en Docker Node 26 fijado por digest
make build

# Ejecutar suite offline completa (lint, higiene, Vitest >=95%, BATS/kcov >=95%, Playwright+Axe)
make qa-all

# Ejecutar laboratorio embebido offline (<60s MCP stdio real sobre fixtures :ro, Zero-Footprint, R3 y R6)
make qa-lab

# Ejecutar laboratorio Playwright + Axe WCAG 2.1 AA sobre snapshots reales (Oscuro/Claro, EN/ES)
make qa-lab-e2e

# Simulaciones locales de publicación (100% offline bajo QA-GIT-GATE-01)
make publish-mcp-dry
make publish-mcp-registry-dry

# Ejecutar el servidor MCP App stdio sobre uno o varios workspaces solo-lectura (100% offline)
node dist/server/index.js --workspace /ruta/al/proyecto --stdio

# Verificar bundle/rutas locales offline o consultar actualizaciones en npm vía CLI opt-in anti-SSRF
node dist/server/index.js doctor --json
node dist/server/index.js doctor --live   # Usa --offline o QA_OFFLINE=1 para cero egresos

# Previsualizar o purgar de forma segura la caché ~/.npm/_npx de @sinfallas/qa-11x-ui (cero subprocesos)
node dist/server/index.js upgrade --dry-run --json
node dist/server/index.js upgrade
```

Incluye `.antigravity-plugin/plugin.json`, `.antigravity-plugin/mcp_config.json` y `server.json` (`io.github.tecno-consultores/qa-11x-ui`).

---

## Mapa Oficial de los 10 Repositorios del Ecosistema QA-11X

| Rol | Repositorio | Propósito | Canal(es) de Distribución |
| :--- | :--- | :--- | :--- |
| **Plano de Control** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Orden global por olas (`ROADMAP`), contratos compartidos (`CONTRACTS`), changelog de suite y specs EARS cross-repo | Git (`DOCS_ONLY` gobernanza) |
| **Motor Central** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Blueprints Estándar QA-11X (`15` stacks), `13` skills modulares, `20` tools MCP canónicas y `14` comandos CLI | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Portal Público** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Portal oficial unificado de usuario final para toda la suite QA-11X (SSG bilingüe, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Laboratorio Ground-Truth** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Banco de pruebas multi-stack, ejecutor A/B opt-in (`benchmarks/agentic/`) y E2E encadenado de 9 repos (`E2E-01`/`E2E-02`) | Clone Git local + Docker Regla Cero |
| **Operaciones de Flota** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Verificador OCI local, certificador de contratos runtime y rotador atómico `@sha256:` (`33` imágenes) | Clone Git aparte + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Adaptadores CI** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Plantillas CI solo-verificación para GitLab CI Components, Azure DevOps, Bitbucket y Forgejo/Gitea | Referencia Git/SHA-40 (GitHub directo + mirror GitLab) |
| **Cumplimiento** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Empaquetador determinista sin código fuente de evidencias NIST OSCAL 1.1.3, matriz de trazabilidad e in-toto/SLSA | Clone Git aparte + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Hub de Gobernanza** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Portal self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 (cero subida de código fuente) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Estudio Visual** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | MCP App `SEP-1865` estrictamente solo-lectura en archivo único (`< 2 MiB`, `1` tool modelo) para Antigravity, VS Code y hosts MCP | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | Validador estadístico `$0` offline (`pass^k`, IC bootstrap), registro versionado y generador de `dist/leaderboard.json` | Clone Git local + alimenta `qa-11x-website` |

---

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md), [`TESTING.es.md`](TESTING.es.md), [`ROADMAP.es.md`](ROADMAP.es.md) y [`CHANGELOG.es.md`](CHANGELOG.es.md) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) y reportar vulnerabilidades de forma privada mediante [`SECURITY.es.md`](SECURITY.es.md).

---

## Licencia

Licencia MIT — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). Consulta [`LICENSE`](LICENSE) para más detalles.
