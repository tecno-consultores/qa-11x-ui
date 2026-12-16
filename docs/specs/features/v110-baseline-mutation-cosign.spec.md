<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: `qa-11x-ui` `v1.1.0` — Read-Only SARIF Baseline, AST Mutation Summary & Cosign Sidecar Badges

- **Spec-ID:** SPEC-UI-V110-BASELINE-MUTATION-COSIGN
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `qa-11x-ui/src/shared/contracts.ts`, `qa-11x-ui/src/server/readers/{sarifReader,workspaceReader,forensicsReader}.ts`, `qa-11x-ui/src/app/components/{SarifPanel,GatesPanel}.vue`, `qa-11x-ui/src/app/i18n/messages.ts`, `qa-11x-ui/tests/`, `qa-11x-ui/e2e/`, `qa-11x-ui/CHANGELOG.{md,es.md}`, `qa-11x-ui/ROADMAP.{md,es.md}`, `qa-11x-ui/TESTING.{md,es.md}`
- **Updated:** 2026-12-16

> **Cross-References:** Implements the `qa-11x-ui v1.1.0` additive panel enhancements in Section 6 of `ecosystem_compatibility_and_docs_plan.md` and **REQ-005(d)** of `qa-11x-ecosystem/docs/specs/ecosystem/wave5-v120-sast-signing-and-trends.spec.md`.

---

## 1. Requirements (EARS)

- **REQ-001** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `sarifReader.ts` (`app_load_sarif_summary`) scans a workspace that contains an optional `.agents/sarif-baseline.json` (`schema_version: "1.0"`, Step 14 M45), THE SYSTEM SHALL read it strictly read-only under `SEC-PATH-01` containment (`O_NOFOLLOW`, rejecting symlinks and duplicate JSON keys), partition SARIF `2.1.0` findings by `partialFingerprints.primaryLocationLineHash` into `activeCount`, `baselinedCount`, and `expiredCount` (`expires_at < now_utc` or forbidden `CRITICAL`/`SEC-03`/`04`/`06`/`10`), and render bilingual EN/ES Active / Baselined / Expired status pills inside existing `SarifPanel.vue` without adding new tabs or tools; IF `.agents/sarif-baseline.json` is malformed, symlinked, or contains duplicate JSON keys THEN `sarifReader.ts` SHALL degrade gracefully with a redacted warning (never crashing the MCP server).
- **REQ-002** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `workspaceReader.ts` (`app_load_workspace_state`) inspects a workspace, THE SYSTEM SHALL read optional `.agents/.cache/mutation_summary.json` (`I8`, `schema_version: "1.0"`) AND detect presence/JSON validity of detached `.agents/artifacts/pr_verdict_attestation.json.cosign.bundle` sidecars (`I1`, strictly read-only, `O_NOFOLLOW`, zero subprocesses, zero network calls), exposing additive optional `mutationSummary` (`mutation_mode`, `mutation_msi_pct`, `status`, `scope_files_count`) and `cosignSidecar` (`present`, `validJson`, `bundlePath`) fields rendered as accessible badges inside existing `GatesPanel.vue` (EN/ES); IF either optional file is absent THEN `workspaceReader.ts` SHALL return `null` / `{ present: false }` with `100%` backward compatibility for `v1.0.0` workspaces.
- **REQ-003** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL preserve `100%` of the frozen `SEP-1865` contract (`schemas/sep1865-server-contract.v1.schema.json`): strictly `1` model-visible tool (`open_qa11x_studio`), strictly `5` `app_*` loaders (`maxItems: 5`), strictly `4` tabs (`gates`, `ast`, `forensics`, `sarif`), empty `_meta.ui.csp` (`0` external origins), `0` `v-html`/`innerHTML`, single-file `dist/app/studio.html` bundle `< 2 MiB`, strictly read-only workspace access (`0` writes, `0` spawned shell/Docker commands), and `forensicsReader.ts` `I8` exclusion of `mutation_summary.json`; IF any `SEP-1865` cap, CSP rule, or bundle size limit is violated THEN `check:hygiene` and Vitest SHALL fail closed (`rc != 0`).
- **REQ-004** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL co-evolve offline regression tests (`QA-TEST-SYNC-01`) across Vitest (`>= 95%` statements/lines/branches), `tests/lab/verify-lab.mjs` (Zero-Footprint `:ro`), and Playwright + Axe WCAG 2.1 AA (`1280x720`, Dark & Light, EN & ES), refresh Graphify AST (`graphify-out/graph.json`), mirror EN/ES docs on `qa-11x-website` (`62` routes / `7` header links), and stop at certified local `git commit` (`QA-GIT-GATE-01`); IF any test or WCAG AA check fails THEN certification SHALL block commit (`rc != 0`).

---

## 2. Out of Scope (Anti-YAGNI)

- Adding new MCP tools, new `app_*` loaders (`> 5`), or new UI tabs (`> 4`).
- Running `cosign` binaries or writing/pruning `.agents/sarif-baseline.json` from `qa-11x-ui` (Studio remains `100%` read-only).
- Modifying `pr_verdict_attestation.json` canonical `attestation_sha256` verification logic (`ATTESTATION_SEAL_KEYS` stays untouched per `I1`).

---

## 3. Contracts & Behavioral Invariants

- **Additive Reader Output (`src/shared/contracts.ts`):**
  - `SarifSummaryPayload`: additive optional `baseline: { present: boolean; activeCount: number; baselinedCount: number; expiredCount: number; forbiddenCount: number }`.
  - `WorkspaceStatePayload`: additive optional `mutationSummary: { mode: 'full' | 'incremental'; msiPct: number | null; status: string; scopeFilesCount: number } | null` and `cosignSidecar: { present: boolean; validBundle: boolean }`.
- **Single-File CSP & Size Cap:** `dist/app/studio.html < 2097152` bytes, `0` external domains, `0` `v-html`.

---

## 4. Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `src/server/readers/sarifBaseline.ts:L135`, `src/server/readers/sarifReader.ts:L584`, `src/app/components/SarifPanel.vue:L125` | `tests/server/readers.test.ts:L828`, `tests/app/studio-ui.test.ts:L641`, `tests/lab/verify-lab.mjs:L310` | Read-only `.agents/sarif-baseline.json` parsing + EN/ES pills in `SarifPanel.vue` |
| REQ-002 | MUST | PASS | `src/server/readers/workspaceWave5.ts:L60`, `src/server/readers/workspaceReader.ts:L505`, `src/app/components/GatesPanel.vue:L218` | `tests/server/readers.test.ts:L1044`, `tests/app/studio-ui.test.ts:L641`, `tests/lab/verify-lab.mjs:L310` | Read-only `.agents/.cache/mutation_summary.json` + `.cosign.bundle` badges in `GatesPanel.vue` |
| REQ-003 | MUST | PASS | `src/server/studioServer.ts:L29`, `src/server/readers/forensicsReader.ts:L29`, `scripts/verify-ui-hygiene.mjs:L1` | `tests/server/v100-contract-freeze.test.ts:L40`, `tests/server/readers.test.ts:L794`, `tests/lab/verify-lab.mjs:L47` | Frozen `SEP-1865` (`1` tool, `5` loaders, `4` tabs, `593 kB < 2 MiB`, `0` `v-html`, empty CSP) |
| REQ-004 | MUST | PASS | `graphify-out/graph.json:L1`, `e2e/studio.e2e.mjs:L60` | `tests/app/studio-ui.test.ts:L641`, `tests/lab/verify-lab.mjs:L310`, `e2e/studio.e2e.mjs:L60` | `33/33` Vitest (`99.21%` L / `95.45%` B), `100%` kcov, `qa-lab` `0.70s` Zero-Footprint, Playwright+Axe `0` violations |
