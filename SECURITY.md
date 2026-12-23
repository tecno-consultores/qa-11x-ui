<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Security Policy — `qa-11x-ui`

## Read-Only Security Boundary

`qa-11x-ui` is engineered as a **strictly read-only** MCP App (`SEP-1865`):

1. **Zero Workspace Mutation:** The MCP server never writes, deletes, renames, or executes files inside observed repositories, never invokes Docker or shell commands on observed repositories, and never performs `git push`.
2. **Strict Path Containment (`SEC-PATH-01`):** Every requested workspace and artifact path is normalized (`NFKC`), checked against null bytes, traversal (`..`), and symlink chains (`fs.lstatSync` + `fs.realpathSync`), and strictly contained within `QA11X_WORKSPACE_ROOTS`.
3. **Bounded Reads & Prototype-Pollution Defense:** Every file read is bounded (`<= 10 MiB`), and JSON parsing strips `__proto__`, `constructor`, and `prototype` keys.
4. **Secret & PII Redaction (`SEC-06` / `SEC-17`):** Forensic transcripts, SARIF messages, checkpoint text, and warnings strip invisible/bidi Unicode characters and ANSI sequences, and redact private keys, Bearer/Basic credentials, JWTs, cloud/provider tokens, URL credentials, emails, and SSNs before sending payloads to the UI.
5. **Single-File CSP & XSS-Free Frontend:** The Vue 3 single-file bundle (`ui://qa-11x/studio.html`, MIME `text/html;profile=mcp-app`) forbids `v-html` and `innerHTML`, declares zero external origins (strict default iframe CSP), and communicates exclusively through `@modelcontextprotocol/ext-apps`.
6. **Opt-In SSRF-Guarded CLI Update Check & Safe `_npx` Cache Purge:** The MCP `stdio` runtime remains `100%` offline with zero outbound traffic. Only the explicit CLI subcommand `qa-11x-ui doctor --live` (suppressed by `--offline` or `QA_OFFLINE=1`) performs a single allowlisted `GET https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` with public-IP DNS pinning, `<= 64 KiB` streaming cap, `<= 5000ms` timeout, and `<= 1` allowlisted redirect. `qa-11x-ui upgrade` never spawns subprocesses or modifies observed workspaces; it only purges verified `@sinfallas/qa-11x-ui` entries inside `~/.npm/_npx` under `SEC-PATH-01` symlink rejection.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

Do not open public GitHub issues for security vulnerabilities. Report privately to `soporte@tecnoconsultores.net` with reproduction steps, impacted version, and minimal redacted proof of concept.
