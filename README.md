<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-ui` (`@sinfallas/qa-11x-ui`)

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](README.es.md) · 📚 **[Full Documentation (`docs-11x`)](https://docs-11x.tecnoconsultores.net/qa-11x/repos/qa-11x-ui/)**

[![License: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![MCP Apps SEP-1865](https://img.shields.io/badge/Spec-MCP_Apps_SEP--1865-22d3ee.svg)](https://github.com/modelcontextprotocol/ext-apps)
[![Read-Only UI](https://img.shields.io/badge/Mode-Read--Only_UI-0ea5e9.svg)](#security--zero-mutation-guarantees)
[![QA-11X Ecosystem](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x-ecosystem)

**Read-only interactive MCP App (`SEP-1865`) and standalone visual studio for the [QA-11X](https://github.com/tecno-consultores/qa-11x) ecosystem.**

`qa-11x-ui` turns structured JSON artifacts emitted by `@sinfallas/mcp-qa-11x` and `qa-11x-ci-adapters` into an interactive side-pane, sidebar, or inline UI inside Antigravity and MCP Apps–compatible IDEs — **without adding a single extra tool to the core 20-tool `@sinfallas/mcp-qa-11x` server** and without duplicating any audit logic.

---

## Visual Views (4 Read-Only Panels)

1. **Gates & Flight Recorder:** Live traffic-light view of `certify_state.json`, atomic checklist from `.agents/.cache/session_checkpoint.json` / `ACTIVE_TASK.md`, `BREAKER-42` health, canonical `attestation_sha256` integrity verification on `pr_verdict_attestation.json` (accepting `manifest_sha256: string | null` per `R1`, highlighting tampered attestations read-only), and optional read-only `.agents/artifacts/ci_gate_result.json` (`schema_version: "1.0.0"`) posture.
2. **AST Blast-Radius Explorer:** Keyboard-accessible SVG viewer over `graphify-out/graph.json` with paginated cluster navigation (`> 250` nodes bounded `<= 250`/page, zero heavy graph libs), configurable `1..4`-hop blast-radius highlighting, directed Tarjan SCC cycle indicators, `.agents/boundaries.json` layer violation overlays, zoom `[0.35, 2.5]`, and one-click symbol context handoff to chat.
3. **Session Forensics (`diagnose-session` `R3`):** Auto-discovers `.agents/.cache/forensics/case.json` alongside `.agents/artifacts/`, unwrapping `{ schema_version: "1.0.0", redact, report }` and `--json` analyze envelopes while keeping legacy flat-report fallback, displaying skill timelines, tool frequency bars, turn/token metrics, and filterable findings across all 5 dimensions.
4. **SARIF & Governance Hygiene (`R6`):** Unified 4-level severity breakdown (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`, mapping `INFO -> LOW`, exact `R6` precedence, ignoring `status: "rejected"` suppressions), `qa-11x-ignore` inventory with explicit `400`-file `qaIgnoreScanTruncated` alert, and `mtime`/size caching.

---

## Architecture (`SEP-1865` Single-File MCP App)

```text
Antigravity / MCP Apps Host (Side Pane, Sidebar, or Inline)
   │  JSON-RPC over postMessage (@modelcontextprotocol/ext-apps)
   ▼
ui://qa-11x/studio.html  (Self-contained Vite bundle < 2 MiB, empty _meta.ui.csp, 0 external assets)
   │  5 app-only tools (visibility: ["app"] — invisible to LLM token budget)
   ▼
@sinfallas/qa-11x-ui MCP Server (stdio, Node 24+ TypeScript, strictly read-only, O_NOFOLLOW)
   ├── .qa-11x.json, session_checkpoint.json & certify_state.json
   ├── .agents/artifacts/pr_verdict_attestation.json (SHA-256 verified) & ci_gate_result.json
   ├── graphify-out/graph.json & .agents/boundaries.json
   ├── .agents/{artifacts,.cache/sarif}/*.sarif
   └── .agents/.cache/forensics/case.json & .agents/artifacts/*diagnose*.json
```

- **Zero LLM Tool Bloat:** Exposes strictly `1` model-visible launcher (`open_qa11x_studio`, wired to `aux_pane` + `global` entrypoints); all `5` data loaders (`app_list_workspaces`, `app_load_workspace_state`, `app_load_ast_graph`, `app_load_session_forensics`, `app_load_sarif_summary`) declare `_meta.ui.visibility: ["app"]`.
- **Automatic Host Theming, Bilingual EN/ES & WCAG 2.1 AA:** Adapts live to host `dark` / `light` theme variables (`applyDocumentTheme` & `applyHostStyleVariables`) and host `ctx.locale` / `.qa-11x.json` `lang` with manual `Dark | Light` and `EN | ES` toggles and zero external i18n/font bloat.
- **FINOS CALM Architecture & Approved EARS Spec:** [`architecture/qa-11x-ui.calm.json`](architecture/qa-11x-ui.calm.json) · [`docs/specs/features/v020-forensics-csp-and-publish.spec.md`](docs/specs/features/v020-forensics-csp-and-publish.spec.md).

---

## Security & Zero-Mutation Guarantees

- **Strictly Read-Only:** Never edits observed workspaces, never executes commands/Docker against observed repos, never runs automatic `git push`, and never mounts `/var/run/docker.sock`.
- **Strict Path Containment (`SEC-PATH-01`):** Eliminates symlink TOCTOU via `O_RDONLY | O_NOFOLLOW` descriptor reads, enforces `QA11X_WORKSPACE_ROOTS` containment, and rejects duplicate JSON keys fail-closed.
- **Strict CSP & Redacted (`SEC-06`):** Explicit empty `_meta.ui.csp` (`connectDomains: []`, `resourceDomains: []`, `frameDomains: []`), defense-in-depth `<meta http-equiv="Content-Security-Policy">`, zero `v-html`/`.innerHTML`, zero external origins, and secret/PII redaction across all rendered data and `isError: true` bridge diagnostics.
- **Local Sovereignty (`QA-GIT-GATE-01`):** Verification-only GitHub Actions CI (`contents: read`, `persist-credentials: false`, SHA-40 pinned actions); local-only `npmjs` and MCP Registry publishing via `scripts/publicar-mcp.sh` (`100755`).

---

## Quick Start (100% Docker, Rule Zero)

```bash
# Build single-file MCP App bundle + stdio MCP server inside pinned Node 26 Docker
make build

# Run full serialized offline QA suite (lint, hygiene, Vitest >=95%, BATS/kcov >=95%, Playwright+Axe)
make qa-all

# Run embedded offline lab (<60s live MCP stdio on :ro fixtures, Zero-Footprint, R3 & R6)
make qa-lab

# Run real-fixture Playwright + Axe WCAG 2.1 AA lab (Dark/Light, EN/ES)
make qa-lab-e2e

# Local publishing dry-runs (100% offline under QA-GIT-GATE-01)
make publish-mcp-dry
make publish-mcp-registry-dry

# Run the MCP App stdio server against one or more read-only workspaces (100% offline)
node dist/server/index.js --workspace /path/to/your-project --stdio

# Verify local bundle/roots offline or check npm updates via SSRF-guarded CLI opt-in
node dist/server/index.js doctor --json
node dist/server/index.js doctor --live   # Pass --offline or QA_OFFLINE=1 for zero egress

# Safely preview or purge stale ~/.npm/_npx cache for @sinfallas/qa-11x-ui (zero subprocesses)
node dist/server/index.js upgrade --dry-run --json
node dist/server/index.js upgrade
```

Includes `.antigravity-plugin/plugin.json`, `.antigravity-plugin/mcp_config.json`, and `server.json` (`io.github.tecno-consultores/qa-11x-ui`).

---

## Official 10-Repository QA-11X Ecosystem

| Role | Repository | Purpose | Distribution Channel(s) |
| :--- | :--- | :--- | :--- |
| **Control Plane** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Global wave order (`ROADMAP`), shared contracts (`CONTRACTS`), suite changelog, and cross-repo EARS specs | Git (`DOCS_ONLY` governance) |
| **Core Engine** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Standard QA-11X blueprints (`15` stacks), `13` modular skills, `20` canonical MCP tools, `14` CLI commands | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Public Portal** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Official unified end-user portal for the entire QA-11X suite (bilingual SSG, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Ground-Truth Lab** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Multi-stack polyrepo testbed, opt-in A/B runner (`benchmarks/agentic/`), and chained 9-repo E2E (`E2E-01`/`E2E-02`) | Local Git clone + Rule Zero Docker |
| **Fleet Ops** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Local OCI digest verifier, runtime contract certifier, and atomic `@sha256:` rotator (`33` images) | Standalone Git clone + `.deb` (`Architecture: all`, `v0.3.0`) |
| **CI Adapters** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Verification-only CI templates for GitLab CI Components, Azure DevOps, Bitbucket, and Forgejo/Gitea | Git ref/SHA-40 (direct GitHub + GitLab mirror) |
| **Compliance** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Deterministic zero-source NIST OSCAL 1.1.3, traceability matrix, and in-toto/SLSA Release Evidence Bundler | Standalone Git clone + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Governance Hub** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 governance portal (zero source upload) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Visual Studio** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | Strictly read-only `SEP-1865` single-file MCP App (`< 2 MiB`, `1` model tool) for Antigravity, VS Code & MCP hosts | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | `$0` offline statistical validator (`pass^k`, bootstrap CI), versioned registry, and `dist/leaderboard.json` builder | Local Git clone + feeds `qa-11x-website` |

---

## Contributing & Community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md), [`TESTING.md`](TESTING.md), [`ROADMAP.md`](ROADMAP.md), and [`CHANGELOG.md`](CHANGELOG.md) before proposing changes or running local validations.
- All participants must abide by our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) and report vulnerabilities privately via [`SECURITY.md`](SECURITY.md).

---

## License

MIT License — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). See [`LICENSE`](LICENSE) for details.
