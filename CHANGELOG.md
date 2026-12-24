<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog — `qa-11x-ui`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CHANGELOG.es.md)

All notable changes to this project will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.0] - 2026-12-24

### Added
- **Accessible SARIF `codeFlows`/`threadFlows` Viewer (`SPEC-UI-V130-SARIF-CODEFLOWS`, `REQ-001..REQ-003`):**
  - Extended `src/shared/contracts.ts` (`SarifCodeFlow`, `SarifCodeFlowStep`) and `src/server/readers/sarifReader.ts` to ingest bounded (`<= 5` flows, `<= 32` steps), `SEC-PATH-01`-validated, secret-redacted `codeFlows`/`threadFlows` while continuing to reject any embedded `snippet`/`contextRegion`/`contents`/`rendered` under `I4/SEC-06`.
  - Added a native collapsible `<details>`/`<summary>` + `<ol>` dataflow disclosure in `src/app/components/SarifPanel.vue` with EN/ES i18n (`src/app/i18n/messages.ts`) and WCAG 2.1 AA Dark/Light tokens (`src/app/styles/tokens.css`), zero raw HTML sinks, zero external dependencies, and preserved `SEP-1865` bundle invariants (`< 2 MiB`, `1` model tool, `5` `app_*` loaders).
  - Co-evolved `tests/server/readers.test.ts`, `tests/app/studio-ui.test.ts`, `src/app/bridge/standaloneSnapshot.ts`, and `e2e/studio.e2e.mjs` (Playwright + Axe WCAG 2.1 AA on expanded `codeFlows`).

## [1.2.0] - 2026-12-23

### Added
- **SSRF-Guarded `doctor --live` Update Check & Safe `_npx` `upgrade` CLI (`SPEC-UI-V120-DOCTOR-AND-UPGRADE`, `REQ-001..REQ-004`):**
  - Added `src/server/cli/ipGuard.ts`, `src/server/cli/npmRegistryFetch.ts`, `src/server/cli/doctorCommand.ts`, `src/server/cli/upgradeCommand.ts`, and `src/server/cli/cliRouter.ts` wired into `src/server/index.ts` while keeping the MCP `stdio` runtime and single-file `studio.html` (`593.03 kB < 2 MiB`, empty `_meta.ui.csp`, `1` model tool, `5` `app_*` loaders) `100%` offline with zero outbound network calls.
  - `qa-11x-ui doctor` validates local bundle containment and allowed roots offline by default (`update_check.status: "skipped_offline"`); `qa-11x-ui doctor --live` performs a single allowlisted `GET https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` guarded by IPv4/IPv6 public-IP DNS verification, IP-pinned TLS with SNI, `<= 64 KiB` streaming cap, `<= 5000ms` timeout, `<= 1` allowlisted redirect with sensitive-header stripping, duplicate-key-safe JSON parsing, strict numeric SemVer comparison, `--offline`/`QA_OFFLINE=1` suppression, and redacted fail-open errors (`<= 200` chars).
  - `qa-11x-ui upgrade [--dry-run] [--json]` safely purges verified `@sinfallas/qa-11x-ui` entries under `~/.npm/_npx` with `SEC-PATH-01` symlink rejection, zero subprocesses, zero mutations to observed workspaces, and IDE MCP reload + `.antigravity-plugin` guidance.
  - Co-evolved `tests/server/doctorUpdateCheck.test.ts`, `tests/server/upgradeCli.test.ts`, and `tests/server/mcp-stdio.test.ts` (`51/51` Vitest, `99.06%` Stmts / `95.53%` Branch / `99.26%` Funcs / `99.11%` Lines; `qa-lab` `5/5` in `1.96s` Zero-Footprint; Playwright+Axe `0` violations; STIG/OWASP `0` findings; Graphify AST `1312` nodes / `2597` edges).

## [1.1.2] - 2026-12-22

### Security, E2E & Laboratory (2026-12-22 Audit Remediation)
- **Strict SHA-256 CSP & Runtime Hardening (`CON-12`):** Replaced `'unsafe-inline'` CSP with Vite `closeBundle` SHA-256 hashes, moved inline styles to `tokens.css`, enforced `MAX_JSON_DEPTH = 128` in `jsonStrict.ts`, JSON/single-quoted secret redaction in `security.ts`, contained `appHtmlPath`/`QA11X_UI_APP_HTML` in `studioServer.ts`, and hardened `scripts/preview-ui.sh` (`QA-UI-003` symlink rejection, OSHP headers, `--read-only`).
- **E2E, L08 & `QA-LAB-11X-STD` (`CON-03`, `CON-07`, `Decision A4`):** Expanded Playwright E2E to 3 viewports (`375/768/1440px`) + live `127.0.0.1` SEP-1865 host-iframe test, added `tests/bats/scripts_ops.bats`, `lighthouserc.cjs`, `.agents/boundaries.json`, expanded Stryker scope, moved nominal fixture AST graph to `graph.fixture.json` (`/tmp`-only materialization), and added 5-scenario `QA-LAB-11X-STD` runner (`tests/lab/run-lab.mjs --json`).

## [1.1.1] - 2026-12-18

### Added
- **Wave 5.5 Stabilization (`v1.2.1`, `C-02`, `C-03`, `H-06`, `M-05`, `M-06`, `M-07`, `M-08`):**
  - Enforced non-baselinable secret rules & `R6` precedence in `sarifBaseline.ts`/`sarifReader.ts` (`C-03`), real SHA-256 verification on Cosign detached sidecars (`C-02`), `SEC-06`/`I4` redaction (`H-06`), and aligned `mutation-summary` schema removing `"skipped"` (`M-06`).
  - Activated Stryker L08 mutation testing (`stryker.conf.json`, `qa-mutation` with `/proc` `ps` shim, **`MSI=84.45%`** across `sarifBaseline.ts`, `sarifReader.ts`, `workspaceWave5.ts`), upgraded `architecture/qa-11x-ui.calm.json` to `QA-11X v3.23`, and hardened `scripts/preview-ui.sh` (`--help`, `--check`, `--json`, `< 2 MiB`) with `tests/bats/preview_ui.bats` (`36/36` Vitest `99.27%/95.84%`, `17/17` BATS `100.00%` kcov, `qa-lab` `0.83s`, `593.10 kB < 2 MiB`, Graphify AST `1,121` nodes / `0` violations).
- **Mandate #5 — Strict AI Token Economy (`QA-AI-TOKEN-ECON-01`, `tests/lab/verify-lab.mjs`):**
  - Locked live MCP `tools/list` (`<= 4096 B`, `<= 160c` per tool, `<= 80c` per parameter) and AI doc budgets (`llms.txt <= 4096 B`, `AGENTS.md <= 8192 B`) with automated offline assertions inside `tests/lab/verify-lab.mjs`.

## [1.1.0] - 2026-12-16

### Added
- **Read-Only SARIF Baseline Partitioning (`SPEC-UI-V110 REQ-001`):** Added `src/server/readers/sarifBaseline.ts` and extended `src/server/readers/sarifReader.ts` to read optional `.agents/sarif-baseline.json` (`schema_version: "1.0"`) under `O_NOFOLLOW` `SEC-PATH-01` containment with duplicate-key rejection, partitioning SARIF `2.1.0` findings by `partialFingerprints.primaryLocationLineHash` into `activeCount`, `baselinedCount`, `expiredCount`, and `forbiddenCount` (`CRITICAL`/`SEC-03`/`04`/`06`/`10`) with bilingual EN/ES status pills in `SarifPanel.vue`.
- **Read-Only AST Mutation Summary & Detached Cosign Sidecar Badges (`SPEC-UI-V110 REQ-002`):** Added `src/server/readers/workspaceWave5.ts` and extended `src/server/readers/workspaceReader.ts` to read optional `.agents/.cache/mutation_summary.json` (`I8`) and validate detached `.agents/artifacts/pr_verdict_attestation.json.cosign.bundle` JSON envelopes (`I1`, `0` subprocesses, `0` network, `ATTESTATION_SEAL_KEYS` untouched), plus optional `ci_gate_result.json` mutation fields, rendered in `GatesPanel.vue`.
- **Wave 5 Regression & Lab Coverage (`REQ-003`, `REQ-004`):** Co-evolved Vitest (`33/33`, `99.23%` Stmts / `95.45%` Branch / `100%` Funcs / `99.21%` Lines), BATS + rootless `kcov` (`9/9`, `100.00%`), embedded `:ro` live MCP stdio lab (`tests/lab/verify-lab.mjs` `0.70s` Zero-Footprint), Playwright + Axe WCAG 2.1 AA (`e2e/studio.e2e.mjs` & `tests/lab/verify-studio-lab.e2e.mjs`, `0` violations across Dark/Light & EN/ES), and refreshed Graphify AST (`graphify-out/graph.json`, `1036` nodes / `1994` edges).

### Changed
- Bumped `@sinfallas/qa-11x-ui` to `1.1.0` across `package.json`, `server.json`, `.antigravity-plugin/plugin.json`, `studioServer.ts`, `studioBridge.ts`, `messages.ts`, and `architecture/qa-11x-ui.calm.json`, preserving `100%` of the frozen `SEP-1865` contract (`1` model tool, `5` `app_*` loaders, `4` tabs, empty `_meta.ui.csp`, `0` `v-html`, single-file `dist/app/studio.html` `593.10 kB < 2 MiB`).

### Fixed
- Excluded `.agents/artifacts/mutation_summary.json` (Wave 4 Step 15 / `M46`) from automatic `diagnose-session` forensic candidate discovery in `src/server/readers/forensicsReader.ts` (`EXCLUDED_ARTIFACTS`, `I8`), preventing non-forensic mutation artifacts from ever triggering degraded forensic warnings (`tests/server/readers.test.ts`).

## [1.0.0] - 2026-12-15

### Added
- Frozen Draft 2020-12 JSON Schemas under `schemas/`: `sep1865-server-contract.v1.schema.json` (`1` model-visible tool `open_qa11x_studio`, `5` `app_*` loaders, `ui://qa-11x/studio.html`, `text/html;profile=mcp-app`, explicit empty `_meta.ui.csp`, `< 2 MiB` bundle) and `antigravity-plugin.v1.schema.json`.
- Offline `v1.0.0` contract-freeze test suite (`tests/server/v100-contract-freeze.test.ts`) verifying version parity across `package.json`, `server.json`, `.antigravity-plugin/plugin.json`, and live `InMemoryTransport` MCP contracts.

### Changed
- Graduated Milestone 3 (`v1.0.0`) across `package.json`, `server.json`, `.antigravity-plugin/plugin.json`, `studioServer.ts`, `studioBridge.ts`, `messages.ts`, and `architecture/qa-11x-ui.calm.json` (`dist/app/studio.html` `589.13 kB < 2 MiB`, `29/29` Vitest `99.17%` Stmts / `95.12%` Branch, `9/9` BATS `100%` `kcov`, `make qa-lab` `0.56s`, Playwright WCAG 2.1 AA `0` violations, `publish-mcp-dry` & `publish-mcp-registry-dry` certified).

## [0.3.0] - 2026-12-14

### Added
- **Milestones 1 & 2 (`v0.2.0`–`v0.3.0`) Spec, Architecture & Enterprise Governance:**
  - Approved EARS feature specification ([`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md)) and valid FINOS CALM `1.2` architecture model ([`architecture/qa-11x-ui.calm.json`](architecture/qa-11x-ui.calm.json)).
  - Upgraded `.qa-11x.json` to `tier: "enterprise"` (`schemaVersion: 3`, `"ROADMAP.md": "enabled"`, `roadmapPolicy: "living"`), replaced `6` stale personal-namespace links with canonical `tecno-consultores/*` URLs, aligned `.antigravity-plugin/plugin.json` author URL to `https://qa-11x.tecnoconsultores.net/`, and synchronized the unified `10`-repo Ecosystem table in `README.{md,es.md}`.
  - Bilingual community governance files ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).
- **Paginated N-Hop AST Explorer, Boundaries Overlay, Bilingual EN/ES UI & CI Gate View (`v0.3.0`):**
  - Added paginated SVG cluster navigation (`> 250` nodes bounded `<= 250`/page, zero heavy graph libs), configurable `1..4`-hop BFS blast-radius highlighting, directed Tarjan SCC cycle detection, and `.agents/boundaries.json` (`layers`, `independence`, `forbidden`) violation overlays across `astAnalysis.ts`, `astGraphReader.ts`, `astLayout.ts`, and `AstExplorerPanel.vue`.
  - Added zero-dependency bilingual `EN` / `ES` UI parity (`src/app/i18n/messages.ts`) driven by host `ctx.locale`, workspace `.qa-11x.json` `lang`, and an explicit `EN | ES` toggle with `0` WCAG 2.1 AA violations across Dark/Light and EN/ES modes.
  - Surfaced optional read-only `.agents/artifacts/ci_gate_result.json` (`schema_version: "1.0.0"`) posture inside `GatesPanel.vue` and added read-only `app_list_workspaces` (`_meta.ui.visibility: ["app"]`) with workspace switcher in `StudioApp.vue` while keeping strictly `1` model-visible tool (`open_qa11x_studio`).
- **Local `npmjs` & MCP Registry Publishing Workflow (`QA-GIT-GATE-01`):**
  - Scoped package to `@sinfallas/qa-11x-ui` (`0.3.0`) with `publishConfig.access: "public"` and `mcpName: "io.github.tecno-consultores/qa-11x-ui"`, added schema-valid `server.json`, executable ephemeral Docker publisher `scripts/publicar-mcp.sh` (`100755`), `Makefile` targets (`publish-mcp{,-dry}`, `publish-mcp-registry{,-dry}`), and BATS + rootless `kcov` (`>= 95%`) coverage (`tests/bats/publicar_mcp.bats`, `make qa-bats`). Live uploads to `npmjs` and the official MCP Registry remain manual local operator actions.
- **Embedded Offline Laboratory (`tests/lab/`):**
  - Implemented trimodal fixtures (`virgin`, `nominal`, `degraded`), adversarial mutants (`tests/lab/mutants/`), `tests/lab/verify-lab.mjs` (`make qa-lab`, `< 60s` live MCP stdio on `:ro` fixtures with SHA-256 Zero-Footprint covering `R1`/`R3`/`R6`), and `tests/lab/verify-studio-lab.e2e.mjs` (`make qa-lab-e2e`, Playwright + Axe WCAG 2.1 AA on real fixture snapshots).

### Changed
- **Forensics `R3` & SARIF `R6` Interoperability + Caching:**
  - Updated `src/server/readers/forensicsReader.ts` (`R3`) to scan `.agents/.cache/forensics/case.json` alongside `.agents/artifacts/` strictly read-only, unwrap `{ schema_version: "1.0.0", redact, report }` and `--json` analyze envelopes, and keep legacy flat-report fallback.
  - Aligned `src/server/readers/sarifReader.ts` (`R6`) to the unified 4-level QA-11X SARIF `2.1.0` precedence (`result.properties.severity > result.properties["security-severity"] > rule.properties.severity > rule.properties["security-severity"] > result.level > rule.defaultConfiguration.level`, mapping `INFO -> LOW`, ignoring `status: "rejected"` suppressions), added explicit `qaIgnoreScanTruncated` alert at the `400`-file cap, and added bounded `mtime`/size caching (`src/server/readers/readerCache.ts`) for AST and SARIF readers.
  - Updated `src/app/bridge/studioBridge.ts` to propagate redacted `isError: true` MCP tool diagnostics cleanly into the UI alert banner.
  - Updated `Makefile` `deps` offline flags (`--offline --trust-lockfile`) and graduated completed Milestones 1 & 2 out of `ROADMAP.{md,es.md}` (Pattern A Living Roadmap).

### Security
- **Strict `SEP-1865` CSP, `O_NOFOLLOW` Containment & Attestation Integrity:**
  - Declared explicit empty `_meta.ui.csp` (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`) in `src/server/studioServer.ts`, added defense-in-depth `<meta http-equiv="Content-Security-Policy">` to `src/app/studio.html`, and extended `scripts/verify-ui-hygiene.mjs` to reject external `url(...)`, `<img src="http">`, and `fetch(` origins in `dist/app/studio.html`.
  - Hardened `src/server/security.ts` and `src/server/jsonStrict.ts` (`SEC-PATH-01`, `SEC-06`) with `O_RDONLY | O_NOFOLLOW` descriptor reads eliminating symlink TOCTOU and strict duplicate JSON key rejection.
  - Added canonical sorted-key `attestation_sha256` (accepting `manifest_sha256: string | null` per `R1`) and optional `hmac_sha256` verification in `src/server/readers/workspaceReader.ts`, highlighting tampered attestations read-only.

## [0.1.0] - 2026-12-13

### Added
- **Read-Only SEP-1865 MCP App Server (`src/server/`):**
  - Single model-visible launcher tool `open_qa11x_studio` wired to `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`) and Antigravity `aux_pane` + `global` entrypoints with optional arguments.
  - Four `APP_ONLY` tools (`visibility: ["app"]`): `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, and `app_load_sarif_summary`.
  - Strict `SEC-PATH-01` realpath/symlink containment against `QA11X_WORKSPACE_ROOTS`, `<= 10 MiB` file-read caps, prototype-pollution safe JSON parsing, and `SEC-06` secret/PII redaction.
  - `QA-CLI-TTY-01` interactive TTY anti-hang guard on the CLI/stdio entrypoint.
- **Single-File Vue 3 + TypeScript Studio UI (`src/app/`):**
  - Built with Vite + `vite-plugin-singlefile` (`< 2 MiB`, zero external origins, zero `v-html`).
  - Official `@modelcontextprotocol/ext-apps` lifecycle (`ontoolinput`, `ontoolresult`, `onhostcontextchanged` registered before `connect()`, plus `applyDocumentTheme` & `applyHostStyleVariables`) with clean standalone preview fallback.
  - DevSecOps WCAG 2.1 AA Dark/Light token system (Electric Cyan + `#46b074` Certified Green) and 4 accessible panels: **Gates & Flight Recorder**, **AST Blast-Radius Explorer**, **Session Forensics**, and **SARIF & Hygiene**.
- **Antigravity Plugin & Rule Zero Docker QA:**
  - `.antigravity-plugin/plugin.json` and `.antigravity-plugin/mcp_config.json` for local plugin testing.
  - Pinned non-root `docker-compose.qa.yml` (`network_mode: none`, `cap_drop: [ALL]`), `Makefile`, `scripts/preview-ui.sh`, `scripts/limpieza.sh`, `scripts/actualizar-grafos-graphify.sh`, `lefthook.yml`, and verification-only `.github/workflows/ci.yml`.
  - Trimodal Vitest (`>= 95%` lines/branches) + real MCP stdio protocol tests + Playwright & `@axe-core/playwright` WCAG 2.1 AA E2E verification across Dark and Light themes.
