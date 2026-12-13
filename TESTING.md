<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Testing Guide — `qa-11x-ui` (Rule Zero Ephemeral Docker)

All verification commands execute inside digest-pinned, non-root, serialized ephemeral Docker containers (`QA_MAX_CONCURRENT_CONTAINERS=1`, `network_mode: none`, `cap_drop: [ALL]`). Never run `node`, `pnpm`, `vitest`, `eslint`, or `playwright` directly on the host.

## Canonical Commands

```bash
# 1. Install locked dependencies (only step requiring network when node_modules is absent)
make deps

# 2. Build single-file dist/app/studio.html + dist/server/index.js (offline)
make build

# 3. Static quality gate (ESLint --max-warnings 0, CC<=5, Prettier, tsc, vue-tsc, UI hygiene, ShellCheck, shfmt)
make qa-lint

# 4. Unit, Vue component & real MCP stdio protocol tests (>= 95% lines/branches, offline)
make qa-unit

# 5. Real Chromium Playwright + @axe-core/playwright WCAG 2.1 AA at 1280x720 (Dark & Light, offline)
make qa-e2e

# 6. Full serialized verification pipeline (offline)
make qa-all

# 7. Clean Level-1 caches (preserves reports & Docker images)
make qa-clean
```

## Verification Matrix

| Layer | Suite | Contract Verified |
| :--- | :--- | :--- |
| L1 Static / SAST | `make qa-lint` | ESLint (`complexity: 5`, `max-params: 4`, `max-depth: 3`, `sonarjs/cognitive-complexity: 15`, `eslint-plugin-security`), Prettier, `tsc`, `vue-tsc`, `shellcheck -x`, `shfmt -i 2 -ci -d`, `0` `v-html`/`innerHTML`, `0` orphan `.vue`, bundle `< 2 MiB`, `0` external URLs. |
| L3 Unit & Trimodal | `make qa-unit` | Virgin (empty workspace), Nominal (full QA-11X artifacts), and Degraded (corrupt JSON, symlinks outside root `SEC-PATH-01`, redacted secrets `SEC-06`, truncated giant AST graph) with `>= 95%` lines/branches. |
| L5 Protocol SDK | `tests/server/mcp-stdio.test.ts` | Real `InMemoryTransport` + real `StdioClientTransport` child process over `dist/server/index.js` asserting `open_qa11x_studio` `_meta.ui.resourceUri`, `aux_pane`/`global` entrypoints, 4 `APP_ONLY` tools (`visibility: ["app"]`), and `resources/read` MIME `text/html;profile=mcp-app`. |
| L9 E2E + A11y | `make qa-e2e` | Real Chromium (`mcr.microsoft.com/playwright:v1.65.2-noble`) at `1280x720` verifying `0` WCAG 2.1 AA Axe violations across all 4 tabs in both Dark and Light themes, AST zoom `[0.35, 2.5]` + keyboard `Enter`/`Space`, viewBox fit, in-flow footer, Forensics/SARIF filters, and `0` console/network errors. |
