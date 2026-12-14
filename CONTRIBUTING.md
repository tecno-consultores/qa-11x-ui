<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🤝 Contributing to `qa-11x-ui`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CONTRIBUTING.es.md)

Thank you for contributing to **`qa-11x-ui`** (`tecno-consultores/qa-11x-ui`), the strictly read-only MCP App (`SEP-1865`) and standalone visual studio for the QA-11X ecosystem.

---

## 1. Repository Invariants & AI Agent Directives

- **Strictly Read-Only & Zero LLM Tool Bloat (`SEP-1865`):** Never write to observed workspaces, never spawn shell/Docker commands against observed repositories, and keep only `open_qa11x_studio` model-visible while all `app_*` data loaders declare `_meta.ui.visibility: ["app"]`.
- **Single-File CSP & Security Hygiene:** Maintain `< 2 MiB` bundle size, zero `v-html`/`innerHTML`, zero external scripts/styles/fonts, `SEC-PATH-01` containment, `SEC-06` redaction, and WCAG 2.1 AA in both Dark and Light themes.
- **AI Coding Agents:** Autonomous agents must follow [AGENTS.md](AGENTS.md) and coordinate artifact schemas (`.qa-11x.json`, `.qa-evidence.json`, `diagnose-session`, SARIF v2.1.0) with `tecno-consultores/qa-11x-ecosystem`.

## 2. How to Propose Changes

1. **Spec Before Code (SDD / EARS):** Non-trivial features require an approved EARS specification (`docs/specs/features/<slug>.spec.md`, `Status: APPROVED`) before implementation; cross-repo changes coordinate with `qa-11x-ecosystem/docs/specs/ecosystem/`.
2. **Co-Evolve Tests (`QA-TEST-SYNC-01`):** Update server & UI Vitest suites (`>= 95%` coverage) and Playwright + `@axe-core/playwright` WCAG 2.1 AA E2E tests alongside every code change.
3. **Bilingual Documentation Parity:** Keep [README.md](README.md), [CHANGELOG.md](CHANGELOG.md), [ROADMAP.md](ROADMAP.md), and [TESTING.md](TESTING.md) synchronized with their 1:1 Spanish mirrors (`*.es.md`), with zero broken links and zero hardcoded host paths (`SEC-06`).
4. **Local Sovereignty (`QA-GIT-GATE-01`):** Use Conventional Commits in English (`feat(ui): ...`, `fix(server): ...`, `docs(ui): ...`). CI must remain strictly verification-only; never add auto-push or publish workflows.

## 3. Mandatory Offline Validation (Rule Zero)

Run all builds, linters, unit tests, and E2E suites inside non-root ephemeral Docker (`--rm --restart=no --network none --cap-drop=ALL`, serialized `QA_MAX_CONCURRENT_CONTAINERS=1`), as documented in [TESTING.md](TESTING.md):

```bash
make qa-all
make clean
```

## 4. Code of Conduct & Security

- All participants must abide by our [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues privately following [SECURITY.md](SECURITY.md) rather than opening public issues.
