<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: `qa-11x-ui` `v1.2.0` — SSRF-Guarded `doctor --live` Update Check & Safe `_npx` `upgrade` CLI

- **Spec-ID:** SPEC-UI-V120-DOCTOR-AND-UPGRADE
- **Status:** APPROVED
- **Lifecycle:** IMPLEMENTED (`Unreleased` / targeting `v1.2.0`)
- **Origin:** FORWARD
- **Scope:** `src/server/cli/{ipGuard,npmRegistryFetch,doctorCommand,upgradeCommand,cliRouter}.ts`, `src/server/index.ts`, `tests/server/{doctorUpdateCheck,upgradeCli,mcp-stdio}.test.ts`, `README.{md,es.md}`, `TESTING.{md,es.md}`, `SECURITY.{md,es.md}`, `CHANGELOG.{md,es.md}`, `llms.txt`
- **Updated:** 2026-12-23
- **Approved-From:** User selection via interactive confirmation (`2026-12-23`: *"Implementar `doctor --live` (anti-SSRF + offline-aware) + `upgrade` con purga segura de caché `_npx` (`--dry-run`/`--json`) manteniendo `stdio` 100% offline"*)

---

## 1. Requirements (EARS)

- **REQ-001** `[MUST]` (`Event-driven` + `Unwanted`): WHEN the operator invokes `qa-11x-ui doctor` (default offline mode, without `--live`), THE SYSTEM SHALL verify local runtime readiness (`server_name`, `version`, `node_version`, compiled single-file bundle presence/size `< 2 MiB` under `SEC-PATH-01` containment, redacted `allowed_roots`) and emit deterministic JSON with `mode: "offline"` and `update_check.status: "skipped_offline"` performing zero network or DNS calls, exiting `0` when the local bundle is valid; IF the compiled `studio.html` bundle is missing, exceeds `2 MiB`, or violates `SEC-PATH-01` containment THEN `doctor` SHALL report `bundle_present: false` with a redacted diagnostic and exit `1`.
- **REQ-002** `[MUST]` (`Event-driven` + `Unwanted`): WHEN the operator invokes `qa-11x-ui doctor --live` without offline mode (`--offline` or `QA_OFFLINE=1|true`), THE SYSTEM SHALL query `https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` via `safeNpmRegistryFetch` guarded by `assertAllowedNpmRegistryUrl` (HTTPS `:443`, strict host `registry.npmjs.org`, strict path `/@sinfallas/qa-11x-ui/latest`, zero query/fragment/userinfo/traversal/control chars, public-IP DNS resolution blocking IPv4/IPv6 loopback, RFC1918, CGNAT, link-local, ULA, multicast, documentation, Teredo, 6to4, NAT64, and IPv4-mapped/embedded IPv6 addresses, IP-pinned TLS with SNI, `<= 64 KiB` streaming byte cap, `<= 5000ms` timeout, `maxRedirects <= 1` re-validated against `assertAllowedNpmRegistryUrl` with sensitive headers stripped), parse JSON fail-closed rejecting duplicate keys, compare strict `major.minor.patch` SemVer numerically against `STUDIO_SERVER_VERSION`, and emit `update_check` (`status: "up_to_date" | "update_available"`, `current_version`, `latest_version`, `update_available`, and `upgrade_command` when newer); IF `--offline` or `QA_OFFLINE=1|true` is set THEN `doctor --live` SHALL skip all network/DNS calls and report `update_check.status: "skipped_offline"`; IF URL/SSRF/DNS/redirect checks fail, response exceeds `64 KiB`, times out, returns HTTP `!= 200`, or returns invalid/duplicate-key JSON or non-SemVer version metadata THEN THE SYSTEM SHALL degrade fail-open to `update_check.status: "error"` with a redacted error summary (`<= 200` chars) without altering the local bundle health exit code.
- **REQ-003** `[MUST]` (`Event-driven` + `Unwanted`): WHEN the operator invokes `qa-11x-ui upgrade [--dry-run] [--json]`, THE SYSTEM SHALL inspect only `<homeDir>/.npm/_npx` under strict `SEC-PATH-01` containment and symlink rejection (`lstatSync` + `realpathSync`) to locate cached `@sinfallas/qa-11x-ui` installations (targeting the entire `_npx/<hash>` directory only when `package.json` exclusively lists `@sinfallas/qa-11x-ui` in `dependencies` with no `devDependencies`/`optionalDependencies`, or otherwise targeting only `node_modules/@sinfallas/qa-11x-ui` and `node_modules/.bin/qa-11x-ui`), remove targeted paths only when `--dry-run` is absent, emit `targeted_paths`, `removed_paths`, `dry_run`, `upgrade_command`, `reload_notice` (IDE MCP process reload warning), and `plugin_notice` (Antigravity plugin host update note), and NEVER execute `npm`/`pnpm`/Docker subprocesses or write to any observed workspace; IF `--dry-run` is passed THEN `upgrade` SHALL perform zero deletions (`removed_paths: []`); IF `<homeDir>/.npm/_npx` does not exist THEN `upgrade` SHALL succeed with `targeted_paths: []` and `removed_paths: []`; IF a symlink inside `_npx` points outside `<homeDir>/.npm/_npx` THEN `upgrade` SHALL fail closed with exit code `1` and zero deletions outside `_npx`.
- **REQ-004** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL preserve `100%` of the frozen `SEP-1865` contract (`schemas/sep1865-server-contract.v1.schema.json`: strictly `1` model-visible tool `open_qa11x_studio`, strictly `5` `app_*` loaders, explicit empty `_meta.ui.csp`, single-file `dist/app/studio.html < 2 MiB`, `0` `v-html`/`.innerHTML`, `0` `fetch(` in `studio.html`), keep MCP `stdio` mode `100%` offline with zero outbound network requests, preserve interactive TTY help (`QA-CLI-TTY-01`), reject unknown CLI subcommands or flags with exit code `2`, maintain `>= 95%` Vitest coverage (`lines`, `branches`, `functions`, `statements`), pass `make qa-all` and `make qa-lab` Zero-Footprint, and refresh Graphify AST (`graphify-out/graph.json`).

---

## 2. Out of Scope (Anti-YAGNI)

- Silent background auto-updating or executing `npm`/`pnpm`/`npx` child processes during MCP `stdio` runtime or CLI commands.
- Adding new MCP tools, new `app_*` loaders (`> 5`), new UI tabs (`> 4`), or any network egress from `dist/app/studio.html`.
- Modifying observed workspaces or running passive network update checks on MCP `stdio` startup.
- Bumping package release version (`package.json`/`server.json`/`plugin.json` remain `1.1.2` until an explicit release is requested; changes are logged under `## [Unreleased]`).

---

## 3. Contracts & Behavioral Invariants

- **CLI Surface (`qa-11x-ui`):**
  - `qa-11x-ui [--workspace <dir>] [--roots <list>] [--app-html <file>] [--stdio]` (MCP stdio server; 100% offline)
  - `qa-11x-ui doctor [--live] [--offline] [--json] [--workspace <dir>] [--roots <list>] [--app-html <file>] [-h|--help]`
  - `qa-11x-ui upgrade [--dry-run] [--json] [-h|--help]`
  - Exit codes: `0` success / help / version, `1` runtime / health / security failure, `2` invalid CLI subcommand or flag.
- **Registry Allowlist:** Exclusively `GET https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` (`<= 64 KiB`, `<= 5000ms`, `maxRedirects <= 1`, IP-pinned TLS).

---

## 4. Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `src/server/cli/doctorCommand.ts:L313`, `src/server/cli/cliRouter.ts:L384` | `tests/server/doctorUpdateCheck.test.ts:L386`, `tests/server/mcp-stdio.test.ts:L221` | Offline-by-default `doctor` validates bundle containment (`< 2 MiB`) with `0` network/DNS calls |
| REQ-002 | MUST | PASS | `src/server/cli/ipGuard.ts:L141`, `src/server/cli/npmRegistryFetch.ts:L145`, `src/server/cli/npmRegistryFetch.ts:L403`, `src/server/cli/doctorCommand.ts:L262` | `tests/server/doctorUpdateCheck.test.ts:L61`, `tests/server/doctorUpdateCheck.test.ts:L125`, `tests/server/doctorUpdateCheck.test.ts:L446`, `tests/server/mcp-stdio.test.ts:L221` | SSRF-guarded `doctor --live` (`registry.npmjs.org`, IPv4/IPv6 public DNS, IP-pinned TLS, `<=64 KiB`, `<=5s`, `<=1` redirect, duplicate-key safe, redacted fail-open error `<=200` chars) |
| REQ-003 | MUST | PASS | `src/server/cli/upgradeCommand.ts:L256`, `src/server/cli/cliRouter.ts:L384` | `tests/server/upgradeCli.test.ts:L65`, `tests/server/mcp-stdio.test.ts:L244` | Safe `~/.npm/_npx` cache purge with `SEC-PATH-01` symlink rejection, `--dry-run`, `--json`, zero subprocesses, IDE reload & plugin notices |
| REQ-004 | MUST | PASS | `src/server/cli/cliRouter.ts:L208`, `src/server/index.ts:L1`, `graphify-out/graph.json:L1` | `tests/server/upgradeCli.test.ts:L207`, `tests/server/mcp-stdio.test.ts:L254` | Frozen `SEP-1865` preserved (`1` tool, `5` loaders, `593 kB < 2 MiB`, empty CSP), `stdio` `100%` offline, `51/51` Vitest (`99.06%` Stmts / `95.53%` Branch), `qa-lab` `5/5` (`1.96s`), Playwright+Axe `0` violations, Graphify AST `1312` nodes |
