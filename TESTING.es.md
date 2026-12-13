<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Guía de Pruebas — `qa-11x-ui` (Rule Zero Docker Efímero)

Todos los comandos de verificación se ejecutan dentro de contenedores Docker efímeros no-root fijados por digest (`QA_MAX_CONCURRENT_CONTAINERS=1`, `network_mode: none`, `cap_drop: [ALL]`). Jamás ejecutes `node`, `pnpm`, `vitest`, `eslint` ni `playwright` directamente en el host.

## Comandos Canónicos

```bash
# 1. Instalar dependencias bloqueadas (único paso que usa red si falta node_modules)
make deps

# 2. Compilar dist/app/studio.html single-file + dist/server/index.js (offline)
make build

# 3. Calidad estática (ESLint --max-warnings 0, CC<=5, Prettier, tsc, vue-tsc, higiene UI, ShellCheck, shfmt)
make qa-lint

# 4. Pruebas unitarias, componentes Vue y protocolo real MCP stdio (>= 95% líneas/ramas, offline)
make qa-unit

# 5. Playwright real Chromium + @axe-core/playwright WCAG 2.1 AA a 1280x720 (Oscuro y Claro, offline)
make qa-e2e

# 6. Pipeline serializado completo (offline)
make qa-all

# 7. Limpiar cachés nivel 1 (conserva reportes e imágenes Docker)
make qa-clean
```

## Matriz de Verificación

| Capa | Suite | Contrato Verificado |
| :--- | :--- | :--- |
| L1 Estático / SAST | `make qa-lint` | ESLint (`complexity: 5`, `max-params: 4`, `max-depth: 3`, `sonarjs/cognitive-complexity: 15`, `eslint-plugin-security`), Prettier, `tsc`, `vue-tsc`, `shellcheck -x`, `shfmt -i 2 -ci -d`, `0` `v-html`/`innerHTML`, `0` `.vue` huérfanos, bundle `< 2 MiB`, `0` orígenes externos. |
| L3 Unitaria & Trimodal | `make qa-unit` | Fixtures Virgen (workspace vacío), Nominal (artefactos QA-11X completos) y Degradado (JSON corrupto, symlinks fuera de root `SEC-PATH-01`, secretos redactados `SEC-06`, grafo AST gigante truncado) con `>= 95%` líneas/ramas. |
| L5 Protocolo SDK | `tests/server/mcp-stdio.test.ts` | `InMemoryTransport` + `StdioClientTransport` real ejecutando `dist/server/index.js`, validando `open_qa11x_studio`, `_meta.ui.resourceUri`, entrypoints `aux_pane`/`global`, 4 tools `APP_ONLY` (`visibility: ["app"]`) y `resources/read` con MIME `text/html;profile=mcp-app`. |
| L9 E2E + A11y | `make qa-e2e` | Chromium real (`mcr.microsoft.com/playwright:v1.65.2-noble`) a `1280x720` verificando `0` violaciones WCAG 2.1 AA en las 4 pestañas en tema oscuro y claro, zoom AST `[0.35, 2.5]` + teclado `Enter`/`Space`, ajuste de `viewBox`, footer en flujo, filtros Forensics/SARIF y `0` errores de consola/red. |
