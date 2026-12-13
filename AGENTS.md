# SPDX-License-Identifier: MIT
<!-- QA-11X Standard Governance -->

# 🤖 AI Agent Directives & Technical Governance — qa-11x-ui

<!-- QA_11X_MCP_CONNECTOR_START -->
## 🤖 QA 11X Thin-Repo Connector (`@sinfallas/mcp-qa-11x`)

Project `qa-11x-ui` enforces **Standard QA-11X** (stacks: `node-backend`, `vue3`). Do NOT duplicate global skills/rules locally in `.agents/`.

- **Language Policy:** Interact in user's prompt language; commits & human docs match README.md/CHANGELOG.md (keep AGENTS.md & .agents/** concise English).
- **Tier & Routing (`qa-11x-architect` + MCP `qa-11x`):** Announce `[QA-11X | Tier: <tier> | Path: <DOCS_ONLY|MICRO_CHANGE|FULL_11X>]` (`.qa-11x.json` v3; default `standard`; ask once if `!tierConfirmedByUser`/missing gov docs; `/plan` reads `<=80L`; sync `CHANGELOG`/`TESTING`/`ROADMAP` pre-commit). Paths: `DOCS_ONLY` (`0` Docker), `MICRO_CHANGE` (`<=3` files), `FULL_11X` (`/plan` + `session_flight_recorder`).
- **Gates:** (1) **Rule Zero** — tests/linters/migrations in non-root ephemeral Docker (`run_ephemeral_qa`/`make`, serialized 1 container at a time; zero parallel subagent `docker run`; `--rm --restart=no --network none` offline); (2) **AST-First & Objective Critique** — `inspect_ast_blast_radius` before edits, skip praise, verify premises; (3) **`QA-TEST-SYNC-01`** — co-evolve unit (`>=95%`), BATS & Karate; (4) **`QA-GIT-GATE-01`** — `certify_11x_gate`, `clean_workspace_11x` (caches; keep reports/images), local `git commit` only (NEVER auto-`git push`).
<!-- QA_11X_MCP_CONNECTOR_END -->

## Project Domain Invariants (`qa-11x-ui`)

- **Strictly Read-Only:** Never write to observed workspaces, never spawn shell/Docker commands against observed repositories, and never execute `git push`.
- **Zero LLM Tool Bloat (SEP-1865):** Only `open_qa11x_studio` is model-visible; all data loaders (`app_*`) declare `_meta.ui.visibility: ["app"]`.
- **Single-File CSP & XSS Hygiene:** Zero `v-html` / `innerHTML`, zero external scripts/styles/fonts, bundle `< 2 MiB`, WCAG 2.1 AA in both Dark and Light themes.
