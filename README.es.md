<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-ui`

[![Licencia: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![MCP Apps SEP-1865](https://img.shields.io/badge/Spec-MCP_Apps_SEP--1865-22d3ee.svg)](https://github.com/modelcontextprotocol/ext-apps)
[![UI Solo-Lectura](https://img.shields.io/badge/Mode-Read--Only_UI-0ea5e9.svg)](#garantías-de-seguridad-y-cero-mutación)
[![Ecosistema QA-11X](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x)

**MCP App interactiva de solo lectura (`SEP-1865`) y estudio visual independiente para el ecosistema [QA-11X](https://github.com/tecno-consultores/qa-11x).**

`qa-11x-ui` transforma los artefactos JSON estructurados que ya genera `@sinfallas/mcp-qa-11x` en una interfaz interactiva en panel lateral, barra lateral o vista embebida dentro de Antigravity e IDEs compatibles con MCP Apps — **sin agregar una sola herramienta adicional al servidor central de 20 herramientas `@sinfallas/mcp-qa-11x`** y sin duplicar motores de auditoría.

---

## Vistas Visuales (4 Paneles de Solo Lectura)

1. **Gates & Flight Recorder:** Vista en vivo de `certify_state.json`, lista atómica de pasos de `.agents/.cache/session_checkpoint.json` / `ACTIVE_TASK.md`, estado de `BREAKER-42` y atestación `pr_verdict_attestation.json` (`APTO PARA MERGE` / `BLOQUEADO`, cobertura diferencial de líneas/ramas).
2. **AST Blast-Radius Explorer:** Visor SVG interactivo y accesible por teclado sobre `graphify-out/graph.json` con búsqueda de símbolos, resaltado de llamadores entrantes y dependencias salientes, controles de zoom acotados `[0.35, 2.5]` y envío de foco al chat del agente.
3. **Session Forensics (`diagnose-session`):** Línea de tiempo visual de skills activadas (`skill_timeline`), barras horizontales de herramientas frecuentes (`top_tools`), contadores de turnos/tokens (`token_and_turn_stats`) y hallazgos filtrables por dimensión/severidad con citas `path:line`.
4. **SARIF & Hygiene:** Tarjetas de severidad (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`) sobre `.agents/artifacts/*.sarif` y `.agents/.cache/sarif/*.sarif`, inventario de supresiones `qa-11x-ignore` y paginación limpia.

---

## Arquitectura (`SEP-1865` Single-File MCP App)

```text
Antigravity / Host MCP Apps (Panel lateral, Barra lateral o Inline)
   │  JSON-RPC sobre postMessage (@modelcontextprotocol/ext-apps)
   ▼
ui://qa-11x/studio.html  (Bundle single-file Vite < 2 MiB, cero recursos externos)
   │  tools app-only (visibility: ["app"] — invisibles para el presupuesto del LLM)
   ▼
qa-11x-ui MCP Server (stdio, Node 24+ TypeScript, estrictamente solo-lectura)
   ├── .qa-11x.json y .agents/.cache/session_checkpoint.json
   ├── .agents/.cache/certify_state.json y .agents/artifacts/pr_verdict_attestation.json
   ├── graphify-out/graph.json
   ├── .agents/artifacts/*.sarif y .agents/.cache/sarif/*.sarif
   └── reporte JSON de diagnose-session
```

- **Cero contaminación al LLM:** Expone únicamente 1 herramienta visible para el modelo (`open_qa11x_studio`, conectada a los entrypoints `aux_pane` + `global`); las 4 herramientas de lectura declaran `visibility: ["app"]`.
- **Tema del host automático + WCAG 2.1 AA:** Se adapta dinámicamente al tema `dark` / `light` del host (`applyDocumentTheme` y `applyHostStyleVariables`) con paleta DevSecOps por defecto (Electric Cyan + `#46b074` Certified Green) y selector manual `Dark | Light`.
- **Vista previa offline independiente:** El mismo bundle single-file puede abrirse en cualquier navegador local vía `./scripts/preview-ui.sh` en Docker.

---

## Garantías de Seguridad y Cero Mutación

- **Estrictamente solo-lectura:** Jamás modifica archivos del proyecto observado, jamás ejecuta comandos de shell/Docker del proyecto observado, jamás ejecuta `git push` y jamás monta `/var/run/docker.sock`.
- **Contención estricta de rutas (`SEC-PATH-01`):** Rechaza symlinks y traversal fuera de `QA11X_WORKSPACE_ROOTS` mediante `fs.realpathSync`.
- **Libre de XSS y redactado (`SEC-06`):** Cero `v-html` / `innerHTML`, CSP por defecto estricta sin orígenes externos y redacción de secretos/PII en todos los fragmentos forenses y de artefactos.
- **Soberanía local (`QA-GIT-GATE-01`):** Sin GitHub Actions de despliegue ni publicación automática; CI ejecuta exclusivamente pruebas y linters.

---

## Inicio Rápido (100% Docker, Rule Zero)

```bash
# Instalar dependencias bloqueadas dentro de Docker Node 26 fijado por digest
make deps

# Compilar bundle single-file + servidor MCP stdio offline
make build

# Ejecutar suite completa QA-11X (ESLint, typecheck, Vitest >=95%, Playwright + Axe WCAG 2.1 AA)
make qa-all

# Vista previa local independiente (solo-lectura en 127.0.0.1:4173)
./scripts/preview-ui.sh

# Ejecutar el servidor MCP App stdio sobre un workspace local
node dist/server/index.js --workspace /ruta/al/proyecto
```

Incluye manifiesto `.antigravity-plugin/plugin.json` y `.antigravity-plugin/mcp_config.json` listos para pruebas locales en Antigravity.

---

## Ecosistema

- **[`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x)** — Estándar QA-11X, blueprints, skills modulares y `@sinfallas/mcp-qa-11x`.
- **[`sinfallas/qa-11x-fleet-sync`](https://github.com/sinfallas/qa-11x-fleet-sync)** — Verificador local de digests OCI y rotador atómico `@sha256:`.
- **[`sinfallas/qa-11x-hub`](https://github.com/sinfallas/qa-11x-hub)** — Portal autohospedado de gobernanza multi-repo y atestaciones criptográficas.
- **[`sinfallas/qa-11x-ci-adapters`](https://github.com/sinfallas/qa-11x-ci-adapters)** — Adaptadores CI de solo verificación para GitLab, Azure Pipelines, Bitbucket y Forgejo.

---

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) y reportar vulnerabilidades de forma privada mediante [`SECURITY.es.md`](SECURITY.es.md).

---

## Licencia

Licencia MIT — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). Consulta [`LICENSE`](LICENSE) para más detalles.
