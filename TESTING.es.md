<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Guía de Pruebas — `qa-11x-ui` (Rule Zero Docker Efímero)

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](TESTING.md) · **Español (Espejo 1:1)**

Todos los comandos de verificación se ejecutan dentro de contenedores Docker efímeros no-root fijados por digest (`QA_MAX_CONCURRENT_CONTAINERS=1`, `network_mode: none`, `cap_drop: [ALL]`, `shm_size: "1gb"`). Jamás ejecutes `node`, `pnpm`, `vitest`, `eslint`, `bats` ni `playwright` directamente en el host.

## Comandos Canónicos

```bash
# 1. Instalar dependencias bloqueadas (soporta QA_OFFLINE=1 --offline --trust-lockfile)
make deps

# 2. Compilar dist/app/studio.html single-file + dist/server/index.js (offline)
make build

# 3. Calidad estática (ESLint --max-warnings 0, CC<=5, Prettier, tsc, vue-tsc, higiene/CSP UI, ShellCheck, shfmt, +x)
make qa-lint

# 4. Pruebas unitarias, componentes Vue y protocolo real MCP stdio (>= 95% líneas/ramas, offline)
make qa-unit

# 5. BATS-core + kcov rootless (>= 95% cobertura sobre scripts/publicar-mcp.sh, offline)
make qa-bats

# 6. Playwright real Chromium + @axe-core/playwright WCAG 2.1 AA a 1280x720 (Oscuro/Claro, EN/ES, offline)
make qa-e2e

# 7. Laboratorio embebido offline (< 60s MCP stdio real sobre fixtures :ro + SHA-256 Zero-Footprint + R3/R6 + mutantes)
make qa-lab

# 8. Laboratorio Playwright + Axe WCAG 2.1 AA sobre snapshots reales (offline)
make qa-lab-e2e

# 9. Pipeline serializado completo (offline)
make qa-all

# 10. Simulaciones locales de publicación offline (QA-GIT-GATE-01)
make publish-mcp-dry
make publish-mcp-registry-dry

# 11. Limpiar cachés nivel 1 (conserva reportes e imágenes Docker)
make qa-clean
```

## Matriz de Verificación

| Capa | Suite | Contrato Verificado |
| :--- | :--- | :--- |
| L1 Estático / SAST | `make qa-lint` | ESLint (`complexity: 5`, `max-params: 4`, `max-depth: 3`, `sonarjs/cognitive-complexity: 15`, `eslint-plugin-security`), Prettier, `tsc`, `vue-tsc`, `shellcheck -x`, `shfmt -i 2 -ci -d`, `+x` (`QA-GIT-MODE-01`), `0` `v-html`/`.innerHTML`, `0` `.vue` huérfanos, `<meta>` CSP de defensa en profundidad, bundle `< 2 MiB` y `0` orígenes externos (`url(...)`/`<img>`/`fetch(`). |
| L3 Unitaria & Trimodal | `make qa-unit` | Lecturas por descriptor `O_NOFOLLOW`, rechazo de claves JSON duplicadas, verificación canónica `attestation_sha256`/`R1`, `ci_gate_result.json` opcional, `R3` `.agents/.cache/forensics/case.json`, `R6` SARIF de 4 niveles + aviso de tope 400 archivos, AST paginado N-hop + ciclos + `.agents/boundaries.json`, verificación anti-SSRF `doctor --live` (`ipGuard`, `npmRegistryFetch`), CLI `upgrade` segura de `_npx`, i18n EN/ES y gobernanza enterprise con `>= 95%` líneas/ramas. |
| L4 Bash / BATS | `make qa-bats` | `tests/bats/publicar_mcp.bats` + `kcov` rootless (`>= 95%`) cubriendo dry-run de `scripts/publicar-mcp.sh`, paridad de registro, guardias CI/root y permisos `0600` en `.env`. |
| L5 Protocolo SDK | `tests/server/mcp-stdio.test.ts` | `InMemoryTransport` + `StdioClientTransport` real ejecutando `dist/server/index.js`, validando estrictamente `1` tool visible al modelo (`open_qa11x_studio`), `5` tools `APP_ONLY` (incl. `app_list_workspaces`), `_meta.ui.csp` vacío explícito y `text/html;profile=mcp-app`. |
| L8 Lab Embebido | `make qa-lab` | MCP stdio vivo sobre `tests/lab/fixtures/{virgin,nominal,degraded}` en `:ro` verificando Zero-Footprint SHA-256, `R1`/`R3`/`R6` y `6` mutantes adversarios fail-closed en `< 60s` offline. |
| L9 E2E + A11y | `make qa-e2e` y `make qa-lab-e2e` | Chromium real (`mcr.microsoft.com/playwright:v1.65.2-noble`, `shm_size: "1gb"`) a `1280x720` verificando `0` violaciones WCAG 2.1 AA en las `4` pestañas en Oscuro/Claro y EN/ES, zoom/saltos/paginación AST, footer en flujo y `0` errores de consola/red. |
