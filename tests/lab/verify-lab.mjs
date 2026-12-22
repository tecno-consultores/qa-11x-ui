// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Embedded offline laboratory (REQ-001, REQ-002, REQ-003, REQ-004, REQ-006):
// Live MCP stdio verification over :ro trimodal fixtures + SHA-256 Zero-Footprint + R1/R3/R6 + adversarial mutants (<60s).

import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const START_MS = Date.now();
const MAX_RUNTIME_MS = 60_000;
const REPO_ROOT = process.cwd();
const SERVER_ENTRY = path.join(REPO_ROOT, 'dist', 'server', 'index.js');
const HYGIENE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'verify-ui-hygiene.mjs');
const FIXTURES_DIR = path.join(REPO_ROOT, 'tests', 'lab', 'fixtures');
const MUTANTS_DIR = path.join(REPO_ROOT, 'tests', 'lab', 'mutants');
const VIRGIN_DIR = path.join(FIXTURES_DIR, 'virgin');
const NOMINAL_DIR = path.join(FIXTURES_DIR, 'nominal');
const DEGRADED_DIR = path.join(FIXTURES_DIR, 'degraded');

function computeTreeManifest(baseDir) {
  const entries = [];
  function walk(dir) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const full = path.join(dir, item.name);
      const rel = path.relative(baseDir, full).replaceAll(path.sep, '/');
      if (item.isDirectory()) {
        entries.push(`D:${rel}`);
        walk(full);
      } else if (item.isFile()) {
        const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        entries.push(`F:${rel}:${digest}`);
      }
    }
  }
  walk(baseDir);
  return crypto.createHash('sha256').update(entries.join('\n')).digest('hex');
}

function assertToolVisibility(tools) {
  const modelVisible = tools.filter((t) => {
    const vis = t._meta?.ui?.visibility;
    return !Array.isArray(vis) || !vis.includes('app');
  });
  assert.deepEqual(
    modelVisible.map((t) => t.name),
    ['open_qa11x_studio'],
    'REQ-002: Strictly 1 model-visible tool (open_qa11x_studio) permitted'
  );
  const appOnlyNames = tools
    .filter((t) => Array.isArray(t._meta?.ui?.visibility) && t._meta.ui.visibility.includes('app'))
    .map((t) => t.name)
    .sort((a, b) => a.localeCompare(b));
  assert.deepEqual(appOnlyNames, [
    'app_list_workspaces',
    'app_load_ast_graph',
    'app_load_sarif_summary',
    'app_load_session_forensics',
    'app_load_workspace_state',
  ]);
}

function materializeNominalWorkspace() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-ui-lab-nominal-'));
  fs.cpSync(NOMINAL_DIR, tmpDir, { recursive: true });
  const fixSrc = path.join(tmpDir, 'graphify-out', 'graph.fixture.json');
  const graphDst = path.join(tmpDir, 'graphify-out', 'graph.json');
  if (fs.existsSync(fixSrc)) {
    fs.renameSync(fixSrc, graphDst);
  }
  return tmpDir;
}

function materializeDegradedWorkspace() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-ui-lab-degraded-'));
  fs.cpSync(DEGRADED_DIR, tmpDir, { recursive: true });
  const cyclicSrc = path.join(tmpDir, 'graphify-out', 'graph.cyclic.fixture.json');
  const graphDst = path.join(tmpDir, 'graphify-out', 'graph.json');
  fs.renameSync(cyclicSrc, graphDst);
  return tmpDir;
}

async function runLiveStdioTrimodalSuite() {
  const runtimeNominalDir = materializeNominalWorkspace();
  const runtimeDegradedDir = materializeDegradedWorkspace();
  const rootsArg = [VIRGIN_DIR, runtimeNominalDir, runtimeDegradedDir].join(path.delimiter);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY, '--roots', rootsArg, '--stdio'],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'qa-11x-ui-lab', version: '1.1.2' });
  await client.connect(transport);

  try {
    // 1. REQ-002 & Mandate #5 (QA-AI-TOKEN-ECON-01): Tool visibility, lean tools/list & doc caps
    const listRes = await client.listTools();
    const { tools } = listRes;
    assertToolVisibility(tools);
    const listBytes = Buffer.byteLength(JSON.stringify(listRes), 'utf8');
    assert.ok(listBytes <= 4096, `QA-AI-TOKEN-ECON-01: tools/list ${listBytes} B > 4096 B`);
    for (const tool of tools) {
      assert.ok((tool.description ?? '').length <= 160, `tool ${tool.name} description > 160c`);
      const props = tool.inputSchema?.properties ?? {};
      for (const [pName, pDef] of Object.entries(props)) {
        assert.ok(
          (pDef?.description ?? '').length <= 80,
          `param ${tool.name}.${pName} description > 80c`
        );
      }
    }
    assert.ok(fs.statSync(path.join(REPO_ROOT, 'llms.txt')).size <= 4096, 'llms.txt > 4096 B');
    assert.ok(fs.statSync(path.join(REPO_ROOT, 'AGENTS.md')).size <= 8192, 'AGENTS.md > 8192 B');

    const resource = await client.readResource({ uri: 'ui://qa-11x/studio.html' });
    const first = resource.contents[0];
    assert.equal(first?.mimeType, 'text/html;profile=mcp-app');
    assert.deepEqual(first?._meta?.ui?.csp, {
      connectDomains: [],
      resourceDomains: [],
      frameDomains: [],
    });
    assert.ok(Buffer.byteLength(first?.text ?? '', 'utf8') < 2 * 1024 * 1024);

    // 2. REQ-002: app_list_workspaces enumerates all 3 configured roots read-only
    const wsListRes = await client.callTool({ name: 'app_list_workspaces', arguments: {} });
    assert.equal(wsListRes.structuredContent.workspaces.length, 3);

    // 3. Virgin fixture: honest empty states across all 4 panels
    const virginWs = await client.callTool({
      name: 'app_load_workspace_state',
      arguments: { workspace_path: VIRGIN_DIR },
    });
    assert.equal(virginWs.structuredContent.mode, 'virgin');
    assert.deepEqual(virginWs.structuredContent.warnings, []);
    const virginAst = await client.callTool({
      name: 'app_load_ast_graph',
      arguments: { workspace_path: VIRGIN_DIR },
    });
    assert.equal(virginAst.structuredContent.mode, 'virgin');
    const virginDiag = await client.callTool({
      name: 'app_load_session_forensics',
      arguments: { workspace_path: VIRGIN_DIR },
    });
    assert.equal(virginDiag.structuredContent.mode, 'virgin');
    const virginSarif = await client.callTool({
      name: 'app_load_sarif_summary',
      arguments: { workspace_path: VIRGIN_DIR },
    });
    assert.equal(virginSarif.structuredContent.mode, 'virgin');

    // 4. Nominal fixture: R1 valid attestation (manifest_sha256: null), ci_gate_result.json, R3 case.json, R6 SARIF, boundaries
    const nomWs = await client.callTool({
      name: 'app_load_workspace_state',
      arguments: { workspace_path: runtimeNominalDir },
    });
    assert.equal(nomWs.structuredContent.mode, 'nominal');
    assert.equal(nomWs.structuredContent.attestation.manifest_sha256, null);
    assert.equal(nomWs.structuredContent.attestation.integrity, 'valid');
    assert.equal(nomWs.structuredContent.ciGateResult.schema_version, '1.0.0');
    assert.equal(nomWs.structuredContent.ciGateResult.verdict, 'PASS');
    assert.equal(nomWs.structuredContent.mutationSummary, null);
    assert.equal(nomWs.structuredContent.cosignSidecar.present, false);

    const nomDiag = await client.callTool({
      name: 'app_load_session_forensics',
      arguments: { workspace_path: runtimeNominalDir },
    });
    assert.equal(nomDiag.structuredContent.mode, 'nominal');
    assert.equal(nomDiag.structuredContent.sourceFile, '.agents/.cache/forensics/case.json');
    assert.equal(nomDiag.structuredContent.schemaVersion, '1.0.0');
    assert.equal(nomDiag.structuredContent.redactLevel, 'evidence');
    assert.equal(nomDiag.structuredContent.totalFindings, 1);

    const nomSarif = await client.callTool({
      name: 'app_load_sarif_summary',
      arguments: { workspace_path: runtimeNominalDir },
    });
    assert.equal(nomSarif.structuredContent.mode, 'nominal');
    // R6: SEC-R6-OVERRIDE -> MEDIUM (beats 9.8), SEC-R6-INFO -> LOW, SEC-R6-SUPPRESSED -> suppressed
    assert.equal(nomSarif.structuredContent.severityCounts.CRITICAL, 0);
    assert.equal(nomSarif.structuredContent.severityCounts.MEDIUM, 1);
    assert.equal(nomSarif.structuredContent.severityCounts.LOW, 1);
    assert.equal(nomSarif.structuredContent.suppressionsCount, 1);
    assert.equal(nomSarif.structuredContent.baseline.present, false);

    const nomAst = await client.callTool({
      name: 'app_load_ast_graph',
      arguments: { workspace_path: runtimeNominalDir, selected_node_id: 'fn:api:openStudio', hop_depth: 2 },
    });
    assert.equal(nomAst.structuredContent.mode, 'nominal');
    assert.equal(nomAst.structuredContent.hasBoundariesConfig, true);
    assert.deepEqual(nomAst.structuredContent.boundaryViolations, []);
    assert.equal(nomAst.structuredContent.outgoingImpactIds.length, 2);

    // 5. Degraded fixture: tampered attestation, SEC-06 redaction, R6 rejected suppression, >250 paginated AST + cycle + boundary violation
    const degWs = await client.callTool({
      name: 'app_load_workspace_state',
      arguments: { workspace_path: runtimeDegradedDir },
    });
    assert.equal(degWs.structuredContent.mode, 'degraded');
    assert.equal(degWs.structuredContent.attestation.integrity, 'tampered');

    const degDiag = await client.callTool({
      name: 'app_load_session_forensics',
      arguments: { workspace_path: runtimeDegradedDir },
    });
    const degMsg = degDiag.structuredContent.findings[0]?.message ?? '';
    assert.equal(degMsg.includes('FAKE_TEST_ONLY_BEARER_987654321'), false);
    assert.equal(degMsg.includes('owner@example.com'), false);
    assert.ok(degMsg.includes('[REDACTED_SECRET]'));
    assert.ok(degMsg.includes('[REDACTED_EMAIL]'));

    const degSarif = await client.callTool({
      name: 'app_load_sarif_summary',
      arguments: { workspace_path: runtimeDegradedDir },
    });
    // R6: status:"rejected" MUST NOT be suppressed -> counted as active HIGH + non-numeric security-severity -> MEDIUM
    assert.equal(degSarif.structuredContent.suppressionsCount, 0);
    assert.equal(degSarif.structuredContent.severityCounts.HIGH, 1);
    assert.equal(degSarif.structuredContent.severityCounts.MEDIUM, 1);

    const degAstPage1 = await client.callTool({
      name: 'app_load_ast_graph',
      arguments: { workspace_path: runtimeDegradedDir, page: 1, page_size: 150, hop_depth: 2 },
    });
    assert.equal(degAstPage1.structuredContent.totalNodes, 260);
    assert.equal(degAstPage1.structuredContent.nodes.length, 150);
    assert.equal(degAstPage1.structuredContent.totalPages, 2);
    assert.ok(degAstPage1.structuredContent.cycleNodeIds.includes('node-0'));
    assert.ok(degAstPage1.structuredContent.boundaryViolations.length >= 1);

    const degAstPage2 = await client.callTool({
      name: 'app_load_ast_graph',
      arguments: { workspace_path: runtimeDegradedDir, page: 2, page_size: 150 },
    });
    assert.equal(degAstPage2.structuredContent.page, 2);
    assert.equal(degAstPage2.structuredContent.nodes.length, 110);
  } finally {
    await client.close();
    fs.rmSync(runtimeNominalDir, { recursive: true, force: true });
    fs.rmSync(runtimeDegradedDir, { recursive: true, force: true });
  }
}

async function runAdversarialMutants() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-ui-lab-mutants-'));
  const wsDir = path.join(sandbox, 'ws');
  const outsideDir = path.join(sandbox, 'outside');
  fs.mkdirSync(path.join(wsDir, '.agents', '.cache', 'forensics'), { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });

  try {
    // Mutant 1: :ro mount write guard (when running in Docker -v .:/app:ro)
    let roRejected = false;
    try {
      fs.writeFileSync(path.join(VIRGIN_DIR, '.ro-write-probe'), 'fail', 'utf8');
      fs.unlinkSync(path.join(VIRGIN_DIR, '.ro-write-probe'));
    } catch {
      roRejected = true;
    }
    assert.equal(roRejected, true, 'REQ-006: Lab fixtures must be mounted strictly :ro inside Docker');

    // Mutant 2: Duplicate JSON keys (.badjson -> .qa-11x.json) + symlink escape (SEC-PATH-01 + O_NOFOLLOW)
    const dupContent = fs.readFileSync(path.join(MUTANTS_DIR, 'duplicate-keys.badjson'), 'utf8');
    fs.writeFileSync(path.join(wsDir, '.qa-11x.json'), dupContent, 'utf8');
    const outsideSecret = path.join(outsideDir, 'secret.json');
    const synthToken = ['ghp', 'FAKE0TEST0ONLY0123456'].join('_');
    fs.writeFileSync(outsideSecret, JSON.stringify({ findings: [{ message: synthToken }] }), 'utf8');
    fs.symlinkSync(outsideSecret, path.join(wsDir, '.agents', '.cache', 'forensics', 'case.json'));

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [SERVER_ENTRY, '--workspace', wsDir, '--stdio'],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'qa-11x-ui-mutants', version: '1.0.0' });
    await client.connect(transport);
    try {
      const dupWs = await client.callTool({ name: 'app_load_workspace_state', arguments: {} });
      assert.equal(dupWs.structuredContent.mode, 'degraded');
      assert.ok(dupWs.structuredContent.warnings.some((w) => w.includes('Duplicate JSON key')));

      const symDiag = await client.callTool({
        name: 'app_load_session_forensics',
        arguments: { report_path: '.agents/.cache/forensics/case.json' },
      });
      assert.equal(symDiag.structuredContent.mode, 'degraded');
      assert.ok(symDiag.structuredContent.warnings[0].includes('SEC-PATH-01'));

      const rootEscape = await client.callTool({
        name: 'app_load_workspace_state',
        arguments: { workspace_path: outsideDir },
      });
      assert.equal(rootEscape.isError, true);
    } finally {
      await client.close();
    }

    // Mutant 3 & 4: XSS v-html, external origins (url/img/fetch), and >= 2 MiB bundle fail verify-ui-hygiene.mjs
    const oversizedHtml = path.join(sandbox, 'oversized.html');
    fs.writeFileSync(
      oversizedHtml,
      `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; frame-src 'none'"></head><body>${'x'.repeat(2 * 1024 * 1024 + 64)}</body></html>`,
      'utf8'
    );
    const mutantBundles = [
      path.join(MUTANTS_DIR, 'xss-vhtml.html.txt'),
      path.join(MUTANTS_DIR, 'external-origin.html.txt'),
      oversizedHtml,
    ];
    for (const bundle of mutantBundles) {
      const res = spawnSync(process.execPath, [HYGIENE_SCRIPT, '--bundle-only', '--bundle', bundle], {
        encoding: 'utf8',
      });
      assert.notEqual(res.status, 0, `Mutant bundle MUST fail hygiene gate: ${bundle}`);
    }

    // Mutant 5: >1 model-visible tool assertion fails closed
    assert.throws(() =>
      assertToolVisibility([
        { name: 'open_qa11x_studio', _meta: { ui: { resourceUri: 'ui://qa-11x/studio.html' } } },
        { name: 'leaked_extra_tool', _meta: {} },
      ])
    );

    // Mutant 6: SEC-06 redaction strips synthetic token formats with 0 leakage
    const { redactSensitiveText } = await import(path.join(REPO_ROOT, 'dist', 'server', 'security.js'));
    const synthSk = ['sk', 'live', 'FAKE_TEST_ONLY_123456'].join('-');
    const redacted = redactSensitiveText(`Leak ${synthToken} and ${synthSk}`);
    assert.equal(redacted.includes(synthToken), false);
    assert.equal(redacted.includes(synthSk), false);
    assert.ok(redacted.includes('[REDACTED_SECRET]'));

    // Mutant 7 (SPEC-UI-V110 REQ-001, REQ-002, REQ-003): Wave 5 live stdio baseline + mutation + cosign sidecar verification
    const w5Dir = path.join(sandbox, 'wave5');
    fs.mkdirSync(path.join(w5Dir, '.agents', '.cache', 'sarif'), { recursive: true });
    fs.mkdirSync(path.join(w5Dir, '.agents', 'artifacts'), { recursive: true });
    const fpBase = 'a'.repeat(64);
    const fpExp = 'b'.repeat(64);
    fs.writeFileSync(
      path.join(w5Dir, '.agents', '.cache', 'sarif', 'opengrep.sarif'),
      JSON.stringify({
        version: '2.1.0',
        runs: [
          {
            tool: { driver: { name: 'opengrep', rules: [] } },
            results: [
              {
                ruleId: 'OG-01',
                level: 'warning',
                message: { text: 'Baselined legacy' },
                partialFingerprints: { primaryLocationLineHash: fpBase },
                locations: [{ physicalLocation: { artifactLocation: { uri: 'src/a.ts' }, region: { startLine: 1 } } }],
              },
              {
                ruleId: 'OG-02',
                level: 'error',
                message: { text: 'Expired legacy' },
                partialFingerprints: { primaryLocationLineHash: fpExp },
                locations: [{ physicalLocation: { artifactLocation: { uri: 'src/b.ts' }, region: { startLine: 2 } } }],
              },
            ],
          },
        ],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(w5Dir, '.agents', 'sarif-baseline.json'),
      JSON.stringify({
        schema_version: '1.0',
        entries: [
          {
            fingerprint: fpBase,
            rule_id: 'OG-01',
            severity: 'MEDIUM',
            owner: 'qa-team',
            reason: 'Planned refactor',
            created_at: new Date(Date.now() - 86_400_000).toISOString(),
            expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          },
          {
            fingerprint: fpExp,
            rule_id: 'OG-02',
            severity: 'HIGH',
            owner: 'qa-team',
            reason: 'Expired debt',
            created_at: '2026-01-01T00:00:00Z',
            expires_at: '2026-02-01T00:00:00Z',
          },
        ],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(w5Dir, '.agents', '.cache', 'mutation_summary.json'),
      JSON.stringify({
        schema_version: '1.0',
        mutation_mode: 'incremental',
        mutation_msi_pct: 89.5,
        status: 'PASSED',
        scope_files: ['src/a.ts'],
      }),
      'utf8'
    );
    const w5AttBytes = fs.readFileSync(
      path.join(NOMINAL_DIR, '.agents', 'artifacts', 'pr_verdict_attestation.json')
    );
    fs.writeFileSync(
      path.join(w5Dir, '.agents', 'artifacts', 'pr_verdict_attestation.json'),
      w5AttBytes
    );
    const w5AttDigestB64 = crypto.createHash('sha256').update(w5AttBytes).digest('base64');
    const w5SigB64 = Buffer.from('lab-synthetic-cosign-signature', 'utf8').toString('base64');
    fs.writeFileSync(
      path.join(w5Dir, '.agents', 'artifacts', 'pr_verdict_attestation.json.cosign.bundle'),
      JSON.stringify({
        mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json',
        messageSignature: {
          messageDigest: { algorithm: 'SHA2_256', digest: w5AttDigestB64 },
          signature: w5SigB64,
        },
      }),
      'utf8'
    );
    const w5Tx = new StdioClientTransport({
      command: process.execPath,
      args: [SERVER_ENTRY, '--workspace', w5Dir, '--stdio'],
      stderr: 'pipe',
    });
    const w5Client = new Client({ name: 'qa-11x-ui-wave5', version: '1.1.2' });
    await w5Client.connect(w5Tx);
    try {
      const w5Ws = await w5Client.callTool({ name: 'app_load_workspace_state', arguments: {} });
      assert.equal(w5Ws.structuredContent.mutationSummary.mode, 'incremental');
      assert.equal(w5Ws.structuredContent.mutationSummary.msiPct, 89.5);
      assert.equal(w5Ws.structuredContent.cosignSidecar.present, true);
      assert.equal(w5Ws.structuredContent.cosignSidecar.validBundle, true);

      // Fail-closed M-06 mutant: mutation_mode='skipped' must be rejected (only full|incremental)
      fs.writeFileSync(
        path.join(w5Dir, '.agents', '.cache', 'mutation_summary.json'),
        JSON.stringify({
          schema_version: '1.0',
          mutation_mode: 'skipped',
          mutation_msi_pct: null,
          status: 'SKIPPED',
        }),
        'utf8'
      );
      const w5SkippedMut = await w5Client.callTool({
        name: 'app_load_workspace_state',
        arguments: {},
      });
      assert.equal(w5SkippedMut.structuredContent.mode, 'degraded');
      assert.equal(w5SkippedMut.structuredContent.mutationSummary, null);
      assert.ok(
        w5SkippedMut.structuredContent.warnings.some((w) => w.includes('Invalid mutation_mode')),
        'M-06: skipped mutation_mode must emit Invalid mutation_mode warning'
      );

      // Fail-closed C-02 mutant: empty messageSignature must never validate
      fs.writeFileSync(
        path.join(w5Dir, '.agents', 'artifacts', 'pr_verdict_attestation.json.cosign.bundle'),
        JSON.stringify({ messageSignature: {} }),
        'utf8'
      );
      const w5BadCosign = await w5Client.callTool({
        name: 'app_load_workspace_state',
        arguments: {},
      });
      assert.equal(w5BadCosign.structuredContent.mode, 'degraded');
      assert.equal(w5BadCosign.structuredContent.cosignSidecar.validBundle, false);

      const w5Sarif = await w5Client.callTool({ name: 'app_load_sarif_summary', arguments: {} });
      assert.equal(w5Sarif.structuredContent.baseline.present, true);
      assert.equal(w5Sarif.structuredContent.baseline.baselinedCount, 1);
      assert.equal(w5Sarif.structuredContent.baseline.expiredCount, 1);
    } finally {
      await w5Client.close();
    }
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}

assert.ok(fs.existsSync(SERVER_ENTRY), `Compiled MCP server missing at ${SERVER_ENTRY}`);

const beforeHash = computeTreeManifest(FIXTURES_DIR);
await runLiveStdioTrimodalSuite();
await runAdversarialMutants();
const afterHash = computeTreeManifest(FIXTURES_DIR);

assert.equal(afterHash, beforeHash, 'REQ-006: Zero-Footprint violated — fixtures SHA-256 changed!');
const elapsedMs = Date.now() - START_MS;
assert.ok(elapsedMs < MAX_RUNTIME_MS, `REQ-006: Lab runtime ${elapsedMs}ms exceeded 60000ms budget`);

process.stdout.write(
  `✅ [qa-lab] Live MCP stdio trimodal + R1/R3/R6 + 6 adversarial mutants passed in ${(elapsedMs / 1000).toFixed(2)}s (Zero-Footprint SHA-256=${afterHash.slice(0, 12)}).\n`
);
