<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Master Living Roadmap (`ROADMAP.md`) — `qa-11x-ui`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](ROADMAP.es.md)

**Project:** `qa-11x-ui` (`tecno-consultores/qa-11x-ui`)  
**Ecosystem Control Plane:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Architecture:** Strictly read-only `SEP-1865` single-file Vue 3 + TypeScript MCP App (`< 2 MiB`, `1` model-visible tool `open_qa11x_studio`, zero external assets, `100%` local sovereignty)  
**Active Tier & Stacks:** `enterprise` · `node-backend`, `vue3`

> **LIVING ROADMAP POLICY (Pattern A — Standard QA-11X):**
> 1. This file tracks **only active (`🚧 In Progress`) and planned (`⏳ Pending`) milestones** so maintainers and AI agents always see current priorities without historical token bloat.
> 2. Once a milestone reaches `100%`, summarize deliverables under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) (and its mirror `CHANGELOG.es.md`) and graduate it out of `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Delivered History (`v0.1.0–v1.2.0`):** Permanently preserved in [`CHANGELOG.md`](CHANGELOG.md), [`TESTING.md`](TESTING.md), [`SECURITY.md`](SECURITY.md), [`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md), [`docs/specs/features/v110-baseline-mutation-cosign.spec.md`](docs/specs/features/v110-baseline-mutation-cosign.spec.md), [`docs/specs/features/v120-doctor-and-upgrade.spec.md`](docs/specs/features/v120-doctor-and-upgrade.spec.md), and `git log`.

---

## 📊 Active & Planned Milestones

| Milestone | Scope & Target Release | Priority, Wave & Dependencies | Status | Progress |
| :--- | :--- | :--- | :---: | :---: |
| **Post-`v1.2.0` Backlog** | `v1.3.0+` — Optional Post-v1.2 Visual Views & Additive Maintenance | P3 · Optional · Zero breaking changes to `SEP-1865` v1 | ⏳ Pending | 0% |

---

## ⏳ Post-`v1.2.0` Backlog (Optional / Deferred)

- [ ] Evaluate optional SARIF `codeFlows`/`threadFlows` taint visualization only if core emitters produce taint flow graphs while keeping single-file bundle `< 2 MiB` and `1` model-visible tool (`open_qa11x_studio`).
- [ ] Track future `SEP-1865` host theme/locale extensions strictly additively within `schemas/sep1865-server-contract.v1.schema.json`.

---

## 🧪 Laboratory Design

### Structure & Execution Profile

- Embedded inside `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs,verify-studio-lab.e2e.mjs}` — **zero separate `-lab` repository**.
- **`make qa-lab` (`< 60s`, default offline):** runs `verify-lab.mjs` in digest-pinned non-root `sinfallas/base-node-ionic:26@sha256:...` (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), spawning live MCP stdio against `:ro` workspace fixtures and asserting SHA-256 Zero-Footprint before and after every call.
- **`make qa-lab-e2e` (separated offline Playwright profile):** runs `verify-studio-lab.e2e.mjs` in pinned `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` (`--network none`, `shm_size: "1gb"`) auditing Dark/Light and EN/ES WCAG 2.1 AA parity on real workspace snapshots.

### Permanent Cross-Repo Regression Guards

- **R1:** Canonical `attestation_sha256` verification accepting `manifest_sha256: string | null`.
- **R3:** Live MCP stdio ingestion of `{ schema_version: "1.0.0", redact, report }` inside `.agents/.cache/forensics/case.json` with explicit empty `_meta.ui.csp`.
- **R6:** Unified 4-level SARIF `2.1.0` precedence (`CRITICAL | HIGH | MEDIUM | LOW`, `INFO -> LOW`) ignoring `status: "rejected"` suppressions.

---

## 🔗 Integration Contracts & Non-Regression

### Consumed Contracts

- **`.qa-11x.json`** (Owner: `qa-testing-blueprints`, `schemaVersion: 3`): tier, stacks, and language posture.
- **`.agents/.cache/{session_checkpoint.json,certify_state.json}` & `.agents/ACTIVE_TASK.md`** (Owner: `qa-testing-blueprints`, `"1.0"` / `2`): flight recorder checklist and `BREAKER-42` stage health.
- **`.agents/artifacts/pr_verdict_attestation.json`** (Owner: `qa-testing-blueprints`, `schema_version: 1`): verdict, diff coverage, and canonical `attestation_sha256` verification (`R1`).
- **`.agents/.cache/forensics/case.json` & `.agents/artifacts/*diagnose*.json`** (Owner: `qa-testing-blueprints`, `schema_version: "1.0.0"`): wrapped `{ report }` forensic payload (`R3`).
- **`.agents/{artifacts,.cache/sarif}/*.sarif`** (Owner: `qa-testing-blueprints`, SARIF `2.1.0`): unified 4-level severity profile and `qa-11x-ignore` inventory (`R6`).
- **`graphify-out/graph.json` & `.agents/boundaries.json`** (Owner: `qa-testing-blueprints`): AST call graph and layer boundary rules.
- **`.agents/artifacts/ci_gate_result.json`** (Owner: `qa-11x-ci-adapters`, `schema_version: "1.0.0"`): optional CI gate summary (incl. additive `mutation_msi_pct`/`mutation_mode`).
- **`.agents/sarif-baseline.json`**, **`.agents/.cache/mutation_summary.json`**, and **`.agents/artifacts/pr_verdict_attestation.json.cosign.bundle`** (Owner: `qa-testing-blueprints`, `schema_version: "1.0"` / Sigstore v0.3): optional Wave 4–5 read-only baseline, AST mutation, and detached Cosign sidecar artifacts (`I1`, `I8`).

### Produced Contracts

- **`SEP-1865` Resource:** `ui://qa-11x/studio.html` (`text/html;profile=mcp-app`, single-file `< 2 MiB`, explicit empty `_meta.ui.csp`, zero external origins).
- **Model-Visible Launcher (`1` tool only):** `open_qa11x_studio` (`aux_pane` + `global` entrypoints, text fallback + `structuredContent`).
- **App-Only Loaders (`_meta.ui.visibility: ["app"]`):** `app_list_workspaces`, `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, and `app_load_sarif_summary`.

---

## 🚫 Out of Scope / Non-Goals

- **Heavy Canvas/WebGL/D3 graph rendering libraries:** threatens the `< 2 MiB` single-file offline bundle cap; paginated accessible SVG covers large workspaces cleanly.
- **SARIF `codeFlows`/`threadFlows` taint graph viewer:** deferred because core emitters currently produce `0` `codeFlows`.
- **Mutating IDE/Studio operations:** executing tests, editing files, fixing findings, invoking Docker, or running `git commit`/`git push` from the UI.
- **External assets, remote fonts, CDNs, or outbound network fetches:** strictly prohibited by `SEP-1865` zero-network default-deny CSP.
