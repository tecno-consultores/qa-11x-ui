<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: v1.3.0 — Accessible SARIF `codeFlows` / `threadFlows` Viewer

- **Spec-ID:** SPEC-UI-V130-SARIF-CODEFLOWS
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `src/shared/contracts.ts`, `src/server/readers/sarifReader.ts`, `src/app/components/SarifPanel.vue`, `src/app/i18n/messages.ts`, `src/app/styles/tokens.css`, `src/app/bridge/standaloneSnapshot.ts`, `tests/server/readers.test.ts`, `tests/app/studio-ui.test.ts`, `e2e/studio.e2e.mjs`
- **Updated:** 2026-12-24

---

## 1. Requirements (EARS)

- **REQ-001** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `src/server/readers/sarifReader.ts` ingests SARIF `2.1.0` findings containing `codeFlows[].threadFlows[].locations[]`, THE SYSTEM SHALL extract ordered sanitized steps (`file`, `line`, redacted optional `message`), validate every step URI under `SEC-PATH-01` (rejecting traversal, schemes, null bytes, and workspace-escaping symlinks with degraded warnings), and apply deterministic bounds (`<= 5` flows per finding, `<= 32` steps per flow); IF any node inside `codeFlows` contains `snippet`, `contextRegion`, `contents`, or `rendered` THEN THE SYSTEM SHALL reject the SARIF file under `I4/SEC-06`.
- **REQ-002** `[MUST]` (`Event-driven` + `Unwanted`): WHEN a finding rendered in `src/app/components/SarifPanel.vue` contains non-empty `codeFlows`, THE SYSTEM SHALL render a native collapsible disclosure (`<details>`/`<summary>` + semantic ordered list `<ol>`, bilingual EN/ES, `0` raw HTML sinks, `0` external dependencies, WCAG 2.1 AA Dark/Light across `375`/`768`/`1440px`); IF `codeFlows` is absent THEN `SarifPanel.vue` SHALL omit the disclosure block without altering existing table layout.
- **REQ-003** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL preserve the frozen `SEP-1865` surface (`1` model-visible tool `open_qa11x_studio`, `5` `app_*` loaders, `4` tabs, explicit empty `_meta.ui.csp`, single-file `dist/app/studio.html < 2 MiB`, `>= 95%` Vitest, Stryker `MSI >= 80%`, `0` Axe WCAG 2.1 AA violations, and Zero-Footprint `qa-lab`); IF bundle hygiene or `SEP-1865` parity fails THEN verification SHALL fail closed (`rc != 0`).

---

## 2. Out of Scope (Anti-YAGNI)

- Canvas/WebGL/D3 graph rendering libraries, new tabs, or new MCP tools.
- Source code previews or snippet rendering inside SARIF findings.

---

## 3. Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `src/shared/contracts.ts:L294`, `src/server/readers/sarifReader.ts:L460` | `tests/server/readers.test.ts:L1913` | Bounded `5/32` `codeFlows` parsing, `SEC-PATH-01` URI validation, and `I4/SEC-06` snippet rejection |
| REQ-002 | MUST | PASS | `src/app/components/SarifPanel.vue:L226`, `src/app/i18n/messages.ts:L150`, `src/app/styles/tokens.css:L630` | `tests/app/studio-ui.test.ts:L750`, `e2e/studio.e2e.mjs:L164` | Native `<details>`/`<summary>` + `<ol>` bilingual EN/ES disclosure with WCAG 2.1 AA Dark/Light parity |
| REQ-003 | MUST | PASS | `src/app/bridge/standaloneSnapshot.ts:L320` | `tests/server/v100-contract-freeze.test.ts:L1`, `e2e/studio.e2e.mjs:L1` | Frozen `SEP-1865` contract, `< 2 MiB` bundle, Vitest `>= 95%`, Stryker `>= 80%`, Zero-Footprint `qa-lab` |
