<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Master Living Roadmap (`ROADMAP.md`) — `qa-11x-ui`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](ROADMAP.es.md)

**Project:** `qa-11x-ui` (`tecno-consultores/qa-11x-ui`)  
**Ecosystem Control Plane:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Architecture:** Strictly read-only `SEP-1865` single-file Vue 3 + TypeScript MCP App (`< 2 MiB`, `1` model-visible tool `open_qa11x_studio`, zero external assets, `100%` local sovereignty)  
**Active Tier & Stacks:** `standard` · `node-backend`, `vue3`

> **LIVING ROADMAP POLICY (Pattern A — Standard QA-11X):**
> 1. This file tracks **only active (`🚧 In Progress`) and planned (`⏳ Pending`) milestones** so maintainers and AI agents always see current priorities without historical token bloat.
> 2. Once a milestone reaches `100%`, summarize deliverables under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) (and its mirror `CHANGELOG.es.md`) and graduate it out of `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Delivered History (`v0.1.0`):** Permanently preserved in [`CHANGELOG.md`](CHANGELOG.md), [`TESTING.md`](TESTING.md), [`SECURITY.md`](SECURITY.md), and `git log`.

---

## 📊 Active & Planned Milestones

| Milestone | Scope & Target Release | Priority, Wave & Dependencies | Status | Progress |
| :--- | :--- | :--- | :---: | :---: |
| **Milestone 1** | `v0.2.0` — Forensics Parity, Strict CSP Hardening, Local Integrity & Embedded Lab | P0 · Wave 2 · Deps: `qa-11x` (Wave 1: `diagnose-session` `v1.0.0`) | ⏳ Pending | 0% |
| **Milestone 2** | `v0.3.0` — Paginated N-Hop AST, Boundaries Overlay, i18n EN/ES & CI Gate View | P1 · Wave 2–3 · Deps: Milestone 1, `qa-11x-ci-adapters` `v0.2.0` | ⏳ Pending | 0% |
| **Milestone 3** | `v1.0.0` — `SEP-1865` Contract Freeze v1 & Cross-Repo Ecosystem E2E | P2 · Wave 3 · Deps: Milestone 2, `qa-11x-lab` `E2E-01`/`E2E-02` | ⏳ Pending | 0% |

---

## ⏳ Milestone 1: `v0.2.0` — Forensics Parity, Strict CSP Hardening, Local Integrity & Embedded Lab

### Deliverables

- [ ] Fix `diagnose-session` interoperability in `src/server/readers/forensicsReader.ts` (R3): scan `.agents/.cache/forensics/case.json` alongside `.agents/artifacts/`, unwrap `{ report }` envelopes (`schema_version: "1.0.0"`), and keep legacy flat-report fallback.
- [ ] Harden `SEP-1865` and standalone CSP: declare explicit empty `_meta.ui.csp` (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`) in `RESOURCE_META` (`src/server/studioServer.ts`), add defense-in-depth `<meta http-equiv="Content-Security-Policy">` to `src/app/studio.html`, and extend `scripts/verify-ui-hygiene.mjs` to reject external `url(...)`, `<img src="http">`, and `fetch(` origins in `dist/app/studio.html`.
- [ ] Verify canonical `attestation_sha256` integrity of `pr_verdict_attestation.json` inside `src/server/readers/workspaceReader.ts`, highlighting tampered local attestations read-only without mutating observed workspaces.
- [ ] Propagate redacted error diagnostics when MCP server tools return `isError: true` in `src/app/bridge/studioBridge.ts`, and expose read-only `app_list_workspaces` (`_meta.ui.visibility: ["app"]`) to switch across configured `QA11X_WORKSPACE_ROOTS`.
- [ ] Align `src/server/readers/sarifReader.ts` to the unified QA-11X SARIF v2.1.0 profile (R6: `result.properties.severity > result.properties.security-severity > rule.properties > level`, 4 levels `CRITICAL|HIGH|MEDIUM|LOW`, ignore `status: "rejected"`), emit an explicit `qaIgnoreScanTruncated` warning when scanning hits the 400-file cap, and add `mtime`/size caching for AST and SARIF readers.
- [ ] Strengthen `src/server/security.ts` (`SEC-PATH-01`, `SEC-06`): eliminate symlink TOCTOU via `O_NOFOLLOW` descriptor reads and reject duplicate JSON keys during parsing.
- [ ] Author `APPROVED` EARS feature specification (`docs/specs/features/v020-forensics-csp-and-publish.spec.md`), upgrade `.qa-11x.json` to `tier: "enterprise"` (`"ROADMAP.md": "enabled"`), fix `6` stale `github.com/sinfallas/qa-11x-*` links → `tecno-consultores/*`, align `.antigravity-plugin/plugin.json` author URL to `https://qa-11x.tecnoconsultores.net/`, and synchronize the unified `10`-repo Ecosystem block in `README.{md,es.md}`.
- [ ] Add local `npmjs` and official MCP Registry publishing workflow (strictly local under `QA-GIT-GATE-01`, zero CI auto-publish): scope package as `@sinfallas/qa-11x-ui` with `"publishConfig": { "access": "public" }` and `"mcpName"`, create `server.json`, add ephemeral Docker `scripts/publicar-mcp.sh`, and wire `make publish-mcp{,-dry}` + `make publish-mcp-registry{,-dry}` with BATS dry-run coverage.
- [ ] Implement embedded offline laboratory in `tests/lab/` with `make qa-lab` (`< 60s`, live MCP stdio on `:ro` fixtures + Zero-Footprint check) and separated `make qa-lab-e2e` (Playwright + `@axe-core/playwright` Dark/Light WCAG 2.1 AA).

### Exit Criteria

- `make qa-all`, `make qa-lab` (`< 60s` offline, `QA_MAX_CONCURRENT_CONTAINERS=1`), and `make qa-lab-e2e` pass inside digest-pinned non-root Docker.
- Single-file bundle `dist/app/studio.html` remains `< 2 MiB` with `0` `v-html`/`.innerHTML`, `0` external origins, `0` WCAG 2.1 AA violations (Dark/Light), and `>= 95%` line/branch coverage.
- Only `1` model-visible tool (`open_qa11x_studio`) is exposed to the LLM; all data loaders stay `_meta.ui.visibility: ["app"]`.

---

## ⏳ Milestone 2: `v0.3.0` — Paginated N-Hop AST, Boundaries Overlay, i18n EN/ES & CI Gate View

### Deliverables

- [ ] Upgrade AST Blast-Radius Explorer (`astGraphReader.ts`, `astLayout.ts`, `AstExplorerPanel.vue`) with paginated SVG cluster navigation (`> 250` nodes without heavy graph libraries), configurable 1..N-hop impact highlighting, cycle indicators, and `.agents/boundaries.json` architectural layer violation overlays.
- [ ] Implement bilingual EN/ES UI parity driven by host `ctx.locale` and workspace `.qa-11x.json` `lang` configuration without adding external i18n runtime bloat.
- [ ] Surface optional read-only `ci_gate_result.json` (`schema_version: "1.0.0"`, from `qa-11x-ci-adapters`) posture inside the Gates & Flight Recorder panel when present in `.agents/artifacts/`.

### Exit Criteria

- `dist/app/studio.html` stays `< 2 MiB` with `0` WCAG 2.1 AA violations across Dark/Light and EN/ES modes.
- `make qa-all`, `make qa-lab` (`< 60s`), and `make qa-lab-e2e` pass with `0` regressions on R3 and R6.

---

## ⏳ Milestone 3: `v1.0.0` — `SEP-1865` Contract Freeze v1 & Cross-Repo Ecosystem E2E

### Deliverables

- [ ] Freeze `SEP-1865` v1 server/app contracts (`open_qa11x_studio`, `visibility: ["app"]` loaders, `ui://qa-11x/studio.html`, `text/html;profile=mcp-app`) and `.antigravity-plugin/plugin.json` with versioned JSON Schemas.
- [ ] Certify live read-only stdio integration inside `qa-11x-lab` `E2E-01` (`golden-chain-offline`) and `E2E-02` (`adversarial-chain-fail-closed`), verifying byte-for-byte Zero-Footprint across all `:ro` observed workspaces.

### Exit Criteria

- `qa-11x-lab` `E2E-01` and `E2E-02` pass with `QA_MAX_CONCURRENT_CONTAINERS=1` and `0` mutations across sibling repositories.
- Release `v1.0.0` certified locally under `QA-GIT-GATE-01` (local `git commit` only; zero auto-`git push` or deploy CI).

---

## 🧪 Laboratory Design

### Structure & Execution Profile

- Embedded inside `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs,verify-studio-lab.e2e.mjs}` — **zero separate `-lab` repository**.
- **`make qa-lab` (`< 60s`, default offline):** runs `verify-lab.mjs` in digest-pinned non-root `sinfallas/base-node-ionic:26@sha256:...` (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), spawning live MCP stdio against `:ro` workspace fixtures and asserting SHA-256 Zero-Footprint before and after every call.
- **`make qa-lab-e2e` (separated offline Playwright profile):** runs `verify-studio-lab.e2e.mjs` in pinned `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` (`--network none`) auditing Dark/Light WCAG 2.1 AA parity on real workspace snapshots.

### Trimodal Fixtures

- **Virgin:** empty workspace directory producing honest Virgin empty states across all 4 panels (`0` crashes, `0` false warnings).
- **Nominal:** `.qa-11x.json` v3 + `session_checkpoint.json` + `certify_state.json` + valid `pr_verdict_attestation.json` + `graphify-out/graph.json` + `.agents/boundaries.json` + `.agents/.cache/forensics/case.json` (`{schema_version: "1.0.0", report}`) + SARIF v2.1.0.
- **Degraded:** malformed JSON, external symlink escape (`SEC-PATH-01`), `> 250`-node AST graph, tampered `attestation_sha256`, unredacted `ghp_`/`Bearer` secrets in forensic traces (`SEC-06`), and SARIF `status: "rejected"` suppressions.

### Adversarial Mutants & Regressions

- **Domain Mutants:** write attempt on `:ro` workspace (Zero-Footprint), unredacted secret output (`SEC-06`), `v-html`/`<script>` XSS sink, extra model-visible MCP tool (`> 1` violating `SEP-1865`), bundle `> 2 MiB` or external origin, and duplicate JSON keys.
- **Permanent Cross-Repo Regressions:** **R3** (live MCP stdio ingestion of `{report}` inside `.agents/.cache/forensics/case.json` with `_meta.ui.csp` and `attestation_sha256` verification) and **R6** (unified 4-level SARIF precedence and `status: "rejected"` handling).

---

## 🔗 Integration Contracts & Non-Regression

### Consumed Contracts

- **`.qa-11x.json`** (Owner: `qa-testing-blueprints`, `schemaVersion: 3`): tier, stacks, and language posture.
- **`.agents/.cache/{session_checkpoint.json,certify_state.json}` & `.agents/ACTIVE_TASK.md`** (Owner: `qa-testing-blueprints`, `"1.0"` / `2`): flight recorder checklist and `BREAKER-42` stage health.
- **`.agents/artifacts/pr_verdict_attestation.json`** (Owner: `qa-testing-blueprints`, `schema_version: 1`): verdict, diff coverage, and canonical `attestation_sha256` verification.
- **`.agents/.cache/forensics/case.json` & `.agents/artifacts/*diagnose*.json`** (Owner: `qa-testing-blueprints`, `schema_version: "1.0.0"`): wrapped `{ report }` forensic payload (R3).
- **`.agents/{artifacts,.cache/sarif}/*.sarif`** (Owner: `qa-testing-blueprints`, SARIF `2.1.0`): unified 4-level severity profile and `qa-11x-ignore` inventory (R6).
- **`graphify-out/graph.json` & `.agents/boundaries.json`** (Owner: `qa-testing-blueprints`): AST call graph and layer boundary rules.
- **`.agents/artifacts/ci_gate_result.json`** (Owner: `qa-11x-ci-adapters`, `schema_version: "1.0.0"`): optional CI gate summary (`v0.3.0`).

### Produced Contracts

- **`SEP-1865` Resource:** `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`, single-file `< 2 MiB`, explicit empty `_meta.ui.csp`, zero external origins).
- **Model-Visible Launcher (`1` tool only):** `open_qa11x_studio` (`aux_pane` + `global` entrypoints, text fallback + `structuredContent`).
- **App-Only Loaders (`_meta.ui.visibility: ["app"]`):** `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, `app_load_sarif_summary`, and `app_list_workspaces` (`v0.2.0`).

### Compatibility & Non-Regression Rules

- **Strictly Read-Only:** zero writes to observed workspaces, zero shell/Docker spawning against observed repos, and zero `docker.sock` mounting.
- **Zero LLM Tool Bloat:** core `@sinfallas/mcp-qa-11x` stays frozen at 20 canonical tools; `qa-11x-ui` exposes strictly `1` model-visible tool (`open_qa11x_studio`).
- **Security & CLI Hygiene:** `SEC-PATH-01` containment, `SEC-06` redaction, `QA-CLI-TTY-01` anti-hang guard, `QA-GIT-GATE-01` verification-only CI.

---

## 🚫 Out of Scope / Non-Goals

- **Heavy Canvas/WebGL/D3 graph rendering libraries:** threatens the `< 2 MiB` single-file offline bundle cap; paginated accessible SVG covers large workspaces cleanly.
- **SARIF `codeFlows`/`threadFlows` taint graph viewer and SARIF baseline diff UI:** deferred post-v1.0 because core emitters currently produce `0` `codeFlows`.
- **Mutating IDE/Studio operations:** executing tests, editing files, fixing findings, invoking Docker, or running `git commit`/`git push` from the UI.
- **External assets, remote fonts, CDNs, or outbound network fetches:** strictly prohibited by `SEP-1865` zero-network default-deny CSP.
