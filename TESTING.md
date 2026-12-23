<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Testing Guide — `qa-11x-ui` (Rule Zero Ephemeral Docker)

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](TESTING.es.md)

All verification commands execute inside digest-pinned, non-root, serialized ephemeral Docker containers (`QA_MAX_CONCURRENT_CONTAINERS=1`, `network_mode: none`, `cap_drop: [ALL]`, `shm_size: "1gb"`). Never run `node`, `pnpm`, `vitest`, `eslint`, `bats`, or `playwright` directly on the host.

## Canonical Commands

```bash
# 1. Install locked dependencies (supports QA_OFFLINE=1 --offline --trust-lockfile)
make deps

# 2. Build single-file dist/app/studio.html + dist/server/index.js (offline)
make build

# 3. Static quality gate (ESLint --max-warnings 0, CC<=5, Prettier, tsc, vue-tsc, UI hygiene/CSP, ShellCheck, shfmt, +x)
make qa-lint

# 4. Unit, Vue component & real MCP stdio protocol tests (>= 95% lines/branches, offline)
make qa-unit

# 5. BATS-core + rootless kcov (>= 95% coverage on scripts/publicar-mcp.sh, offline)
make qa-bats

# 6. Real Chromium Playwright + @axe-core/playwright WCAG 2.1 AA at 1280x720 (Dark/Light, EN/ES, offline)
make qa-e2e

# 7. Embedded offline lab (< 60s live MCP stdio on :ro fixtures + SHA-256 Zero-Footprint + R3/R6 + mutants)
make qa-lab

# 8. Real-fixture Playwright + Axe WCAG 2.1 AA lab (offline)
make qa-lab-e2e

# 9. Full serialized verification pipeline (offline)
make qa-all

# 10. Offline local publish dry-runs (QA-GIT-GATE-01)
make publish-mcp-dry
make publish-mcp-registry-dry

# 11. Clean Level-1 caches (preserves reports & Docker images)
make qa-clean
```

## Verification Matrix

| Layer | Suite | Contract Verified |
| :--- | :--- | :--- |
| L1 Static / SAST | `make qa-lint` | ESLint (`complexity: 5`, `max-params: 4`, `max-depth: 3`, `sonarjs/cognitive-complexity: 15`, `eslint-plugin-security`), Prettier, `tsc`, `vue-tsc`, `shellcheck -x`, `shfmt -i 2 -ci -d`, `+x` (`QA-GIT-MODE-01`), `0` `v-html`/`.innerHTML`, `0` orphan `.vue`, defense-in-depth CSP `<meta>`, bundle `< 2 MiB`, `0` external `url(...)`/`<img>`/`fetch(` origins. |
| L3 Unit & Trimodal | `make qa-unit` | `O_NOFOLLOW` descriptor reads, duplicate JSON key rejection, canonical `attestation_sha256`/`R1`, optional `ci_gate_result.json`, `R3` `.agents/.cache/forensics/case.json`, `R6` 4-level SARIF + 400-file truncation warning, paginated N-hop AST + cycles + `.agents/boundaries.json`, SSRF-guarded `doctor --live` update check (`ipGuard`, `npmRegistryFetch`), safe `_npx` `upgrade` CLI, EN/ES i18n, and enterprise governance with `>= 95%` lines/branches. |
| L4 Bash / BATS | `make qa-bats` | `tests/bats/publicar_mcp.bats` + rootless `kcov` (`>= 95%`) covering `scripts/publicar-mcp.sh` dry-run, registry parity, CI/root guards, and `0600` `.env` handling. |
| L5 Protocol SDK | `tests/server/mcp-stdio.test.ts` | `InMemoryTransport` + live `StdioClientTransport` child process over `dist/server/index.js` asserting strictly `1` model tool (`open_qa11x_studio`), `5` `APP_ONLY` tools (incl. `app_list_workspaces`), explicit empty `_meta.ui.csp`, and `text/html;profile=mcp-app`. |
| L8 Embedded Lab | `make qa-lab` | Live MCP stdio against `:ro` `tests/lab/fixtures/{virgin,nominal,degraded}` asserting SHA-256 Zero-Footprint, `R1`/`R3`/`R6`, and `6` adversarial fail-closed mutants in `< 60s` offline. |
| L9 E2E + A11y | `make qa-e2e` & `make qa-lab-e2e` | Real Chromium (`mcr.microsoft.com/playwright:v1.65.2-noble`, `shm_size: "1gb"`) at `1280x720` verifying `0` WCAG 2.1 AA Axe violations across all `4` tabs in Dark/Light and EN/ES, AST zoom/hops/pagination, in-flow footer, and `0` console/network errors. |
