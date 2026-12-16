// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clearAstReaderCache, loadAstGraph } from '../../src/server/readers/astGraphReader.js';
import {
  DEFAULT_FORENSICS_CASE_REL,
  loadSessionForensics,
} from '../../src/server/readers/forensicsReader.js';
import {
  clearSarifReaderCache,
  loadSarifSummary,
  MAX_SOURCE_SCAN_FILES,
} from '../../src/server/readers/sarifReader.js';
import { loadWorkspaceState } from '../../src/server/readers/workspaceReader.js';
import {
  createTempWorkspaces,
  populateDegradedWorkspace,
  populateNominalWorkspace,
  sealAttestationJson,
  type TempWorkspaceHandle,
} from '../helpers/trimodalFixtures.js';

let handle: TempWorkspaceHandle | null = null;
const originalAttKey = process.env.QA11X_ATTESTATION_KEY;

afterEach(() => {
  handle?.cleanup();
  handle = null;
  clearAstReaderCache();
  clearSarifReaderCache();
  if (originalAttKey === undefined) {
    delete process.env.QA11X_ATTESTATION_KEY;
  } else {
    process.env.QA11X_ATTESTATION_KEY = originalAttKey;
  }
});

function writeRel(baseDir: string, rel: string, content: string): void {
  const full = path.join(baseDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

describe('Read-only artifact readers — REQ-001, REQ-003, REQ-004 Trimodal (Virgin / Nominal / Degraded)', () => {
  it('handles Virgin empty workspaces cleanly with zero warnings', () => {
    handle = createTempWorkspaces();
    const ws = loadWorkspaceState(handle.dir);
    expect(ws.mode).toBe('virgin');
    expect(ws.warnings).toEqual([]);
    expect(ws.config).toBeNull();
    expect(ws.checkpoint).toBeNull();
    expect(ws.attestation).toBeNull();
    expect(ws.ciGateResult).toBeNull();
    expect(ws.breakerHealth.hasData).toBe(false);

    const ast = loadAstGraph(handle.dir);
    expect(ast.mode).toBe('virgin');
    expect(ast.nodes).toEqual([]);
    expect(ast.hasBoundariesConfig).toBe(false);

    const diag = loadSessionForensics(handle.dir);
    expect(diag.mode).toBe('virgin');
    expect(diag.findings).toEqual([]);

    const sarif = loadSarifSummary(handle.dir);
    expect(sarif.mode).toBe('virgin');
    expect(sarif.filesScanned).toEqual([]);
    expect(sarif.qaIgnoreCount).toBe(0);
    expect(sarif.qaIgnoreScanTruncated).toBe(false);
  });

  it('REQ-001 & REQ-003: parses Nominal R1/R3/R6 workspace artifacts, valid SHA-256 seal, ci_gate_result.json & case.json', () => {
    handle = createTempWorkspaces();
    populateNominalWorkspace(handle.dir);

    const ws = loadWorkspaceState(handle.dir);
    expect(ws.mode).toBe('nominal');
    expect(ws.config?.tier).toBe('standard');
    expect(ws.config?.stacks).toEqual(['node-backend', 'vue3']);
    expect(ws.checkpoint?.task_id).toBe('TASK-NOMINAL-01');
    expect(ws.checkpoint?.last_script_run?.cmd).toBe('make qa-unit');
    expect(ws.certifyStages).toHaveLength(2);
    expect(ws.breakerHealth.blocked).toBe(false);
    expect(ws.attestation?.verdict).toBe('APTO PARA MERGE');
    expect(ws.attestation?.manifest_sha256).toBeNull();
    expect(ws.attestation?.integrity).toBe('valid');
    expect(ws.ciGateResult?.schema_version).toBe('1.0.0');
    expect(ws.ciGateResult?.verdict).toBe('PASS');
    expect(ws.activeTaskPreview).toContain('S3-TESTS');

    const ast = loadAstGraph(handle.dir, { selectedNodeId: 'n1' });
    expect(ast.mode).toBe('nominal');
    expect(ast.totalNodes).toBe(3);
    expect(ast.incomingCallers.map((n) => n.id)).toEqual(['n3']);
    expect(ast.outgoingCallees.map((n) => n.id)).toEqual(['n2']);

    // Cache hit + query filter
    const astFiltered = loadAstGraph(handle.dir, { query: 'workspaceReader' });
    expect(astFiltered.nodes).toHaveLength(1);
    expect(astFiltered.nodes[0]?.id).toBe('n2');

    // R3: auto-discovers .agents/.cache/forensics/case.json envelope
    const diag = loadSessionForensics(handle.dir);
    expect(diag.mode).toBe('nominal');
    expect(diag.sourceFile).toBe(DEFAULT_FORENSICS_CASE_REL);
    expect(diag.schemaVersion).toBe('1.0.0');
    expect(diag.redactLevel).toBe('evidence');
    expect(diag.skillTimeline).toHaveLength(1);
    expect(diag.tokenAndTurnStats.tool_calls).toBe(9);
    expect(diag.findings).toHaveLength(2);

    // Explicit R3 --json stdout analyze envelope
    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-cli.json',
      JSON.stringify({
        schema_version: '1.0.0',
        mode: 'analyze',
        redact: 'skeleton',
        exported_files: ['.agents/.cache/forensics/case.json'],
        report: {
          transcript_path: 'cli.jsonl',
          findings: [],
          skill_timeline: [],
          token_and_turn_stats: {
            total_events: 1,
            tool_calls: 0,
            approx_tokens: 10,
            top_tools: [],
          },
        },
      })
    );
    const diagCli = loadSessionForensics(handle.dir, '.agents/artifacts/diagnose-cli.json');
    expect(diagCli.mode).toBe('nominal');
    expect(diagCli.redactLevel).toBe('skeleton');

    const sarif = loadSarifSummary(handle.dir);
    expect(sarif.mode).toBe('nominal');
    expect(sarif.severityCounts.CRITICAL).toBe(1);
    expect(sarif.suppressionsCount).toBe(1);
    expect(sarif.qaIgnoreCount).toBe(2);
    expect(sarif.findings).toHaveLength(2);

    // Cache hit with filter
    const sarifFiltered = loadSarifSummary(handle.dir, {
      severity: 'CRITICAL',
      query: 'handler',
      page: 1,
      pageSize: 1,
    });
    expect(sarifFiltered.totalFindings).toBe(1);
    expect(sarifFiltered.findings[0]?.ruleId).toBe('R-CRIT');
  });

  it('REQ-003: verifies canonical attestation_sha256, optional HMAC-SHA256, R1 manifest_sha256 & ci_gate_result errors', () => {
    handle = createTempWorkspaces();
    const baseCore = {
      schema_version: 1,
      generated_at_utc: '2026-12-14T10:01:00Z',
      git_head_sha: 'abc123456789',
      git_tree_sha: '987654321abc987654321abc987654321abc9876',
      worktree_clean: true,
      manifest_sha256: 'a'.repeat(64),
      verdict: 'APTO PARA MERGE',
      risk_level: 'BAJO',
      changed_files: [],
      ast_dependents: [],
      qa_evidence_stages: ['unit'],
      diff_coverage: { status: 'PASS', line_coverage_pct: null, branch_coverage_pct: 96.0 },
      release_gate: { decision: 'GO', scope: 'full' },
      breaker_health: { blocked: false, max_streak: 0, total_oscillations: 0 },
      blocking_reasons: [],
    };

    // Valid HMAC when QA11X_ATTESTATION_KEY matches
    process.env.QA11X_ATTESTATION_KEY = 'unit-test-hmac-secret';
    writeRel(
      handle.dir,
      '.agents/artifacts/pr_verdict_attestation.json',
      sealAttestationJson(baseCore, 'unit-test-hmac-secret')
    );
    const wsValidHmac = loadWorkspaceState(handle.dir);
    expect(wsValidHmac.mode).toBe('nominal');
    expect(wsValidHmac.attestation?.integrity).toBe('valid');
    expect(wsValidHmac.attestation?.hmac_verified).toBe(true);
    expect(wsValidHmac.attestation?.manifest_sha256).toBe('a'.repeat(64));
    expect(wsValidHmac.attestation?.diff_coverage.line_coverage_pct).toBeNull();

    // Tampered HMAC
    process.env.QA11X_ATTESTATION_KEY = 'different-key';
    const wsBadHmac = loadWorkspaceState(handle.dir);
    expect(wsBadHmac.mode).toBe('degraded');
    expect(wsBadHmac.attestation?.integrity).toBe('tampered');
    expect(wsBadHmac.attestation?.hmac_verified).toBe(false);
    delete process.env.QA11X_ATTESTATION_KEY;

    // Tampered attestation_sha256
    writeRel(
      handle.dir,
      '.agents/artifacts/pr_verdict_attestation.json',
      JSON.stringify({ ...baseCore, attestation_sha256: '0'.repeat(64) })
    );
    const wsTampered = loadWorkspaceState(handle.dir);
    expect(wsTampered.mode).toBe('degraded');
    expect(wsTampered.attestation?.integrity).toBe('tampered');

    // Missing attestation_sha256 -> unverified
    writeRel(handle.dir, '.agents/artifacts/pr_verdict_attestation.json', JSON.stringify(baseCore));
    const wsUnverified = loadWorkspaceState(handle.dir);
    expect(wsUnverified.attestation?.integrity).toBe('unverified');

    // Invalid non-null manifest_sha256 (not 64-hex) -> tampered
    writeRel(
      handle.dir,
      '.agents/artifacts/pr_verdict_attestation.json',
      sealAttestationJson({ ...baseCore, manifest_sha256: 'not-a-valid-sha256' })
    );
    const wsBadManifest = loadWorkspaceState(handle.dir);
    expect(wsBadManifest.attestation?.integrity).toBe('tampered');

    // Unsupported ci_gate_result.json schema_version -> degraded warning
    writeRel(
      handle.dir,
      '.agents/artifacts/ci_gate_result.json',
      JSON.stringify({ schema_version: '2.0.0', provider: 'gitlab', verdict: 'PASS' })
    );
    const wsBadCi = loadWorkspaceState(handle.dir);
    expect(wsBadCi.ciGateResult).toBeNull();
    expect(wsBadCi.warnings.some((w) => w.includes('Unsupported schema_version'))).toBe(true);
  });

  it('REQ-003: enforces R6 4-level SARIF precedence, ignores rejected suppressions, and flags 400-file truncation', () => {
    handle = createTempWorkspaces();
    writeRel(
      handle.dir,
      '.agents/artifacts/r6-precedence.sarif',
      JSON.stringify({
        version: '2.1.0',
        runs: [
          {
            tool: {
              driver: {
                name: 'r6-checker',
                rules: [
                  { id: 'R1', properties: { severity: 'LOW', 'security-severity': '9.9' } },
                  { id: 'R2', properties: { 'security-severity': '8.2' } },
                  { id: 'R3', properties: { severity: 'INFO' } },
                  { id: 'R4', defaultConfiguration: { level: 'error' } },
                ],
              },
            },
            results: [
              // 1. result.properties.severity beats result.properties['security-severity']
              { ruleId: 'R1', properties: { severity: 'MEDIUM', 'security-severity': '9.9' } },
              // 2. result.properties['security-severity'] beats rule.properties.severity
              { ruleId: 'R1', properties: { 'security-severity': '9.1' } },
              // 3. rule.properties.severity (LOW) beats rule.properties['security-severity'] (9.9)
              { ruleId: 'R1', level: 'error' },
              // 4. rule.properties['security-severity'] (8.2 -> HIGH)
              { ruleId: 'R2', level: 'note' },
              // 5. INFO maps to LOW
              { ruleId: 'R3', level: 'error' },
              // 6. rule.defaultConfiguration.level (error -> HIGH)
              { ruleId: 'R4' },
              // 7. status:"rejected" MUST NOT be suppressed or counted as qa-11x-ignore
              {
                ruleId: 'R4',
                suppressions: [{ status: 'rejected', justification: 'qa-11x-ignore: rejected' }],
              },
              // 8. Scientific/signed/invalid CVSS string edge branches for R6 finite float parser
              { ruleId: 'R4', properties: { 'security-severity': '+1e1' } },
              { ruleId: 'R4', properties: { 'security-severity': '.5' } },
              { ruleId: 'R4', properties: { 'security-severity': '1e2e3' } },
              { ruleId: 'R4', properties: { 'security-severity': '' } },
            ],
          },
        ],
      })
    );
    const r6 = loadSarifSummary(handle.dir);
    expect(r6.severityCounts.CRITICAL).toBe(2);
    expect(r6.severityCounts.HIGH).toBe(5);
    expect(r6.severityCounts.MEDIUM).toBe(1);
    expect(r6.severityCounts.LOW).toBe(3);
    expect(r6.suppressionsCount).toBe(0);
    expect(r6.qaIgnoreCount).toBe(0);

    // Duplicate JSON key in SARIF -> degraded warning
    writeRel(handle.dir, '.agents/artifacts/dup.sarif', '{"version":"2.1.0","runs":[],"runs":[]}');
    const dupSarif = loadSarifSummary(handle.dir);
    expect(dupSarif.mode).toBe('degraded');
    expect(dupSarif.warnings.some((w) => w.includes('Duplicate JSON key'))).toBe(true);

    // 400-file source scan truncation warning (qaIgnoreScanTruncated=true)
    const bigWs = createTempWorkspaces();
    try {
      const srcDir = path.join(bigWs.dir, 'src');
      fs.mkdirSync(srcDir, { recursive: true });
      for (let i = 0; i < MAX_SOURCE_SCAN_FILES + 3; i += 1) {
        fs.writeFileSync(
          path.join(srcDir, `f_${String(i).padStart(4, '0')}.ts`),
          'export const x = 1;\n',
          'utf8'
        );
      }
      const truncSarif = loadSarifSummary(bigWs.dir);
      expect(truncSarif.qaIgnoreScanTruncated).toBe(true);
      expect(truncSarif.warnings.some((w) => w.includes('qaIgnoreScanTruncated=true'))).toBe(true);
    } finally {
      bigWs.cleanup();
    }
  });

  it('REQ-004: supports paginated AST (>250), 1..4-hop BFS, Tarjan cycles, and .agents/boundaries.json overlays', () => {
    handle = createTempWorkspaces();
    writeRel(
      handle.dir,
      'graphify-out/graph.json',
      JSON.stringify({
        nodes: [
          {
            id: 'n_api',
            label: 'apiEntry',
            source_file: 'src/api/entry.ts',
            kind: 'function',
            community: 0,
          },
          {
            id: 'n_svc',
            label: 'svcRun',
            source_file: 'src/service/run.ts',
            kind: 'function',
            community: 1,
          },
          {
            id: 'n_dom',
            label: 'domCore',
            source_file: 'src/domain/core.ts',
            kind: 'function',
            community: 2,
          },
          {
            id: 'n_modA',
            label: 'modAFn',
            source_file: 'src/mods/alpha/a.ts',
            kind: 'function',
            community: 3,
          },
          {
            id: 'n_modB',
            label: 'modBFn',
            source_file: 'src/mods/beta/b.ts',
            kind: 'function',
            community: 3,
          },
          {
            id: 'n_shared',
            label: 'sharedFn',
            source_file: 'src/mods/shared/s.ts',
            kind: 'function',
            community: 3,
          },
          {
            id: 'n_self',
            label: 'recursiveFn',
            source_file: 'src/domain/rec.ts',
            kind: 'function',
            community: 2,
          },
          {
            id: 'n_test',
            label: 'testHelper',
            source_file: 'tests/helper.ts',
            kind: 'function',
            community: 4,
          },
          {
            id: 'n_nofile',
            label: 'bareLib',
            source_file: '',
            kind: 'external',
            community: 4,
          },
        ],
        links: [
          { source: 'n_api', target: 'n_svc', relation: 'calls' },
          { source: 'n_svc', target: 'n_dom', relation: 'calls' },
          // Upward layer violation + 3-node cycle (n_dom -> n_api)
          { source: 'n_dom', target: 'n_api', relation: 'calls' },
          // Independence violation (alpha -> beta) and allowed shared edge (alpha -> shared)
          { source: 'n_modA', target: 'n_modB', relation: 'calls' },
          { source: 'n_modA', target: 'n_shared', relation: 'calls' },
          // Self-loop cycle
          { source: 'n_self', target: 'n_self', relation: 'calls' },
          // Bare-token forbidden target with empty source_file + dangling edge
          { source: 'n_dom', target: 'n_nofile', relation: 'calls' },
          { source: 'n_api', target: 'ghost_node', relation: 'calls' },
          // Structural relation & test path skipped by boundary checker
          { source: 'n_dom', target: 'n_api', relation: 'declares' },
          { source: 'n_test', target: 'n_api', relation: 'calls' },
        ],
      })
    );
    writeRel(
      handle.dir,
      '.agents/boundaries.json',
      JSON.stringify({
        rules_sets: [
          { kind: 'layers', root: 'src', layers: ['api', 'service', 'domain'] },
          { kind: 'layers', root: '', layers: ['only_one'] },
          {
            kind: 'independence',
            root: 'src/mods',
            modules: ['alpha', 'beta'],
            shared: ['src/mods/shared'],
          },
          {
            kind: 'forbidden',
            rules: [
              { source: 'src/domain', forbidden: ['///', 'src/api', 'bareLib'] },
              'ignored-non-record',
            ],
          },
        ],
      })
    );

    const ast2Hop = loadAstGraph(handle.dir, {
      selectedNodeId: 'n_api',
      hopDepth: 2,
      page: 1,
      pageSize: 4,
    });
    expect(ast2Hop.hopDepth).toBe(2);
    expect(ast2Hop.totalPages).toBe(3);
    expect(ast2Hop.nodes).toHaveLength(4);
    expect(ast2Hop.outgoingImpactIds).toContain('n_svc');
    expect(ast2Hop.outgoingImpactIds).toContain('n_dom');
    expect(ast2Hop.cycleNodeIds).toEqual(['n_api', 'n_dom', 'n_self', 'n_svc']);
    expect(ast2Hop.hasBoundariesConfig).toBe(true);
    expect(ast2Hop.boundaryViolations.some((v) => v.kind === 'layers')).toBe(true);
    expect(ast2Hop.boundaryViolations.some((v) => v.kind === 'independence')).toBe(true);
    expect(ast2Hop.boundaryViolations.some((v) => v.kind === 'forbidden')).toBe(true);

    // Page 2 returns remaining nodes cleanly
    const astPage2 = loadAstGraph(handle.dir, { selectedNodeId: 'n_api', page: 2, pageSize: 4 });
    expect(astPage2.page).toBe(2);
    expect(astPage2.nodes).toHaveLength(4);

    // Malformed / non-array / invalid kind / duplicate-key boundaries.json degrades cleanly
    writeRel(handle.dir, '.agents/boundaries.json', JSON.stringify({ not_rules: true }));
    expect(loadAstGraph(handle.dir).mode).toBe('degraded');

    writeRel(handle.dir, '.agents/boundaries.json', JSON.stringify({ rules_sets: [] }));
    expect(loadAstGraph(handle.dir).mode).toBe('degraded');

    writeRel(
      handle.dir,
      '.agents/boundaries.json',
      JSON.stringify({ rules_sets: [{ kind: 'unknown_kind' }] })
    );
    expect(loadAstGraph(handle.dir).warnings[0]).toContain('invalid rule kind');

    writeRel(handle.dir, '.agents/boundaries.json', '{"rules_sets":[],"rules_sets":[]}');
    expect(loadAstGraph(handle.dir).warnings[0]).toContain('Duplicate JSON key');
  });

  it('handles Degraded workspaces: corrupt JSON, SEC-PATH-01 symlink, SEC-06 redaction, giant graph pagination', () => {
    handle = createTempWorkspaces();
    populateDegradedWorkspace(handle.dir, handle.outsideDir);

    const ws = loadWorkspaceState(handle.dir);
    expect(ws.mode).toBe('degraded');
    expect(ws.warnings.length).toBeGreaterThanOrEqual(2);
    expect(ws.warnings.some((w) => w.includes('Symlink'))).toBe(true);
    expect(ws.breakerHealth.blocked).toBe(true);
    expect(ws.breakerHealth.maxStreak).toBe(3);
    expect(ws.certifyStages[0]?.status).toBe('BLOCKED');

    const ast = loadAstGraph(handle.dir, { maxNodes: 50, selectedNodeId: 'node-10' });
    expect(ast.mode).toBe('nominal');
    expect(ast.totalNodes).toBe(300);
    expect(ast.nodes).toHaveLength(50);
    expect(ast.totalPages).toBe(6);
    expect(ast.truncated).toBe(true);
    expect(ast.incomingCallers[0]?.id).toBe('node-9');
    expect(ast.outgoingCallees[0]?.id).toBe('node-11');

    const diag = loadSessionForensics(handle.dir);
    expect(diag.mode).toBe('nominal');
    expect(diag.findings[0]?.message).not.toContain('ghp_');
    expect(diag.findings[0]?.message).not.toContain('supersecrettoken12345');
    expect(diag.findings[0]?.message).not.toContain('user@example.com');
    expect(diag.findings[0]?.message).not.toContain('sk-live-');
    expect(diag.findings[0]?.message).toContain('[REDACTED_SECRET]');

    const explicitEscape = loadSessionForensics(handle.dir, '../outside/secret.json');
    expect(explicitEscape.mode).toBe('degraded');
    expect(explicitEscape.warnings[0]).toContain('SEC-PATH-01');

    const explicitMissing = loadSessionForensics(handle.dir, '.agents/artifacts/missing.json');
    expect(explicitMissing.mode).toBe('virgin');

    const sarif = loadSarifSummary(handle.dir);
    expect(sarif.mode).toBe('degraded');
    expect(sarif.warnings.length).toBeGreaterThanOrEqual(1);

    writeRel(handle.dir, 'graphify-out/graph.json', '{ bad');
    const brokenAst = loadAstGraph(handle.dir);
    expect(brokenAst.mode).toBe('degraded');
    expect(brokenAst.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it('covers edge schemas across certify_state, AST malformed links, forensics discovery, and SARIF edge cases', () => {
    handle = createTempWorkspaces();

    const outsideTask = path.join(handle.outsideDir, 'task.md');
    fs.writeFileSync(outsideTask, '# outside', 'utf8');
    fs.mkdirSync(path.join(handle.dir, '.agents'), { recursive: true });
    fs.symlinkSync(outsideTask, path.join(handle.dir, '.agents', 'ACTIVE_TASK.md'));
    writeRel(
      handle.dir,
      '.agents/.cache/session_checkpoint.json',
      JSON.stringify({ status: 'CERTIFIED_CLEAN', task_id: 'T2', completed_steps: [123, 'A'] })
    );
    writeRel(
      handle.dir,
      '.agents/.cache/certify_state.json',
      JSON.stringify({
        sessions: {
          'a:1': 'not-an-object',
          'b:1': { updated_at: '2026-12-01T00:00:00Z', stage_runs: { lint: [] } },
          'c:2': {
            updated_at: '2026-12-14T12:00:00Z',
            stage_runs: {
              lint: [{ fingerprints: ['x1'], recorded_at: '2026-12-14T11:00:00Z' }],
              empty: ['not-an-object'],
            },
            streaks: { lint: 1 },
            oscillations: { lint: 0 },
          },
        },
      })
    );
    const ws = loadWorkspaceState(handle.dir);
    expect(ws.mode).toBe('degraded');
    expect(ws.checkpoint?.status).toBe('CERTIFIED_CLEAN');
    expect(ws.certifyStages.find((s) => s.stage === 'lint')?.status).toBe('FAIL');
    expect(ws.certifyStages.find((s) => s.stage === 'empty')?.status).toBe('PASS');

    writeRel(handle.dir, '.agents/.cache/certify_state.json', JSON.stringify({ sessions: {} }));
    expect(loadWorkspaceState(handle.dir).breakerHealth.hasData).toBe(false);

    writeRel(
      handle.dir,
      'graphify-out/graph.json',
      JSON.stringify({
        nodes: [null, { label: 'missing-id' }, { id: 'a', label: 'A' }, { id: 'a', label: 'dup' }],
        edges: [
          null,
          { source: 123, target: 'a' },
          { source: 'a', target: 'a' },
          { source: 'a', target: 'a' },
        ],
      })
    );
    const astEdge = loadAstGraph(handle.dir, { maxNodes: Number.NaN, hopDepth: Number.NaN });
    expect(astEdge.nodes).toHaveLength(1);
    expect(astEdge.edges).toHaveLength(2);

    const outsideGraph = path.join(handle.outsideDir, 'g.json');
    fs.writeFileSync(outsideGraph, '{}', 'utf8');
    fs.unlinkSync(path.join(handle.dir, 'graphify-out', 'graph.json'));
    fs.symlinkSync(outsideGraph, path.join(handle.dir, 'graphify-out', 'graph.json'));
    expect(loadAstGraph(handle.dir).mode).toBe('degraded');

    writeRel(handle.dir, '.agents/artifacts/other.json', JSON.stringify({ hello: 'world' }));
    writeRel(handle.dir, '.agents/artifacts/session-broken.json', '{ bad');
    expect(loadSessionForensics(handle.dir).mode).toBe('degraded');
    expect(loadSessionForensics(handle.dir, '.agents/artifacts/other.json').mode).toBe('degraded');
    expect(loadSessionForensics(handle.dir, '.agents/artifacts/session-broken.json').mode).toBe(
      'degraded'
    );

    writeRel(
      handle.dir,
      '.agents/artifacts/forensic-valid.json',
      JSON.stringify({
        skill_timeline: [null, { skill: '' }, { skill: 'refactoring-ui' }],
        token_and_turn_stats: {
          total_events: 5,
          tool_calls: 2,
          approx_tokens: 50,
          top_tools: [null, { tool: '' }, { tool: 'read_file', count: 2 }],
        },
        findings: [null, { dimension: 'unknown_dim', severity: 'WEIRD', message: 'fallback' }],
      })
    );
    const diagEdge = loadSessionForensics(handle.dir);
    expect(diagEdge.mode).toBe('nominal');
    expect(diagEdge.skillTimeline).toHaveLength(1);
    expect(diagEdge.findings[0]?.dimension).toBe('plan_and_evidence_gaps');
    expect(diagEdge.findings[0]?.severity).toBe('INFO');

    writeRel(
      handle.dir,
      '.agents/artifacts/full.sarif',
      JSON.stringify({
        version: '2.1.0',
        runs: [
          null,
          {
            tool: {
              driver: {
                rules: [
                  null,
                  { id: 'CVSS-HIGH', properties: { 'security-severity': 7.5 } },
                  { id: 'CVSS-MED', properties: { 'security-severity': '5.0' } },
                  { id: 'CVSS-LOW', properties: { 'security-severity': 2.1 } },
                  { id: 'EXPLICIT-LOW', properties: { severity: 'LOW' } },
                ],
              },
            },
            results: [
              null,
              { ruleId: 'CVSS-HIGH', locations: [{}] },
              { ruleId: 'CVSS-MED', properties: { 'security-severity': 'bad' } },
              { ruleId: 'CVSS-LOW', suppressions: [null, { status: 'rejected' }] },
              { ruleId: 'EXPLICIT-LOW' },
              { ruleId: 'LVL-ERR', level: 'error' },
              { ruleId: 'LVL-WARN', level: 'warning' },
              { ruleId: 'LVL-NOTE', level: 'note' },
            ],
          },
        ],
      })
    );
    writeRel(handle.dir, 'src/nested/deep.ts', 'export const clean = 1;\n');
    writeRel(handle.dir, 'src/nested/oversized.ts', 'x'.repeat(600 * 1024));
    fs.symlinkSync(handle.outsideDir, path.join(handle.dir, 'src', 'ext-link'));
    const sarifEdge = loadSarifSummary(handle.dir, { query: 'CVSS', page: 99, pageSize: 2 });
    expect(sarifEdge.severityCounts.HIGH).toBe(2);
    expect(sarifEdge.severityCounts.MEDIUM).toBe(2);
    expect(sarifEdge.severityCounts.LOW).toBe(3);
    expect(sarifEdge.totalFindings).toBe(3);
    expect(sarifEdge.page).toBe(2);

    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-minimal.json',
      JSON.stringify({ findings: [] })
    );
    const diagMin = loadSessionForensics(handle.dir, '.agents/artifacts/diagnose-minimal.json');
    expect(diagMin.skillTimeline).toEqual([]);

    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-stats-only.json',
      JSON.stringify({ token_and_turn_stats: { total_events: 1 } })
    );
    const diagStats = loadSessionForensics(
      handle.dir,
      '.agents/artifacts/diagnose-stats-only.json'
    );
    expect(diagStats.findings).toEqual([]);

    writeRel(handle.dir, '.qa-11x.json', JSON.stringify({ schemaVersion: 'v3', stacks: 'bad' }));
    writeRel(
      handle.dir,
      '.agents/.cache/certify_state.json',
      JSON.stringify({
        sessions: {
          'm:1': {
            updated_at: '2026-12-14T00:00:00Z',
            stage_runs: { unit: [{ recorded_at: '' }] },
          },
          'm:0': { updated_at: '2026-12-12T00:00:00Z', runs: [{ recorded_at: '2026-12-12' }] },
        },
      })
    );
    writeRel(handle.dir, '.agents/artifacts/pr_verdict_attestation.json', JSON.stringify([1, 2]));
    const edgeWs = loadWorkspaceState(handle.dir);
    expect(edgeWs.config?.schemaVersion).toBeNull();
    expect(edgeWs.config?.stacks).toEqual([]);
    expect(edgeWs.warnings.some((w) => w.includes('Invalid JSON object'))).toBe(true);

    writeRel(
      handle.dir,
      '.agents/.cache/certify_state.json',
      JSON.stringify({
        sessions: {
          'legacy:1': {
            updated_at: '2026-12-14T00:00:00Z',
            runs: [{ fingerprints: [], recorded_at: '2026-12-14T00:00:00Z' }],
          },
        },
      })
    );
    expect(loadWorkspaceState(handle.dir).certifyStages[0]?.stage).toBe('qa');

    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-envelope-bad.json',
      JSON.stringify({ schema_version: '1.0.0', redact: 'evidence', report: 'bad' })
    );
    expect(
      loadSessionForensics(handle.dir, '.agents/artifacts/diagnose-envelope-bad.json').mode
    ).toBe('degraded');

    writeRel(handle.dir, '.agents/artifacts/no-runs.sarif', JSON.stringify({ version: '2.1.0' }));
    writeRel(
      handle.dir,
      '.agents/artifacts/bad-results.sarif',
      JSON.stringify({ version: '2.1.0', runs: [{ tool: {}, results: 'invalid' }] })
    );
    const sarifNoRuns = loadSarifSummary(handle.dir, { severity: 'CRITICAL' });
    expect(sarifNoRuns.warnings.some((w) => w.includes('Invalid SARIF'))).toBe(true);

    writeRel(handle.dir, '.agents/artifacts/diagnose-array.json', JSON.stringify([1, 2, 3]));
    expect(loadSessionForensics(handle.dir, '.agents/artifacts/diagnose-array.json').mode).toBe(
      'degraded'
    );

    const unreadableWs = createTempWorkspaces();
    try {
      const target = path.join(
        unreadableWs.dir,
        '.agents',
        'artifacts',
        'diagnose-unreadable.json'
      );
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, '{"findings":[]}', 'utf8');
      fs.chmodSync(target, 0o000);
      const res = loadSessionForensics(unreadableWs.dir);
      expect(res.mode).toBe('degraded');
      fs.chmodSync(target, 0o600);
    } finally {
      unreadableWs.cleanup();
    }

    const symWs = createTempWorkspaces();
    try {
      fs.mkdirSync(path.join(symWs.dir, '.agents'), { recursive: true });
      fs.symlinkSync(symWs.outsideDir, path.join(symWs.dir, '.agents', 'artifacts'));
      expect(loadSessionForensics(symWs.dir).mode).toBe('virgin');
      expect(loadSarifSummary(symWs.dir).filesScanned).toEqual([]);
    } finally {
      symWs.cleanup();
    }

    fs.unlinkSync(path.join(handle.dir, 'graphify-out', 'graph.json'));
    writeRel(
      handle.dir,
      'graphify-out/graph.json',
      JSON.stringify({
        nodes: [
          { id: 'x1', name: 'altName', file: 'src/alt.ts', type: 'class' },
          { id: 'x2', label: 'second' },
        ],
        links: [
          { source: null, target: 'x1' },
          { source: 123, target: 'x2' },
          { source: 'x1', target: 'x2', type: 'uses' },
          { source: 'x1', target: 'x2', type: 'uses' },
        ],
      })
    );
    const altAst = loadAstGraph(handle.dir, { selectedNodeId: 'x1' });
    expect(altAst.nodes[0]?.label).toBe('altName');
    expect(altAst.edges[0]?.relation).toBe('uses');
    expect(altAst.outgoingCallees).toHaveLength(1);

    writeRel(handle.dir, 'graphify-out/graph.json', JSON.stringify({ nodes: [], links: [] }));
    const emptyAst = loadAstGraph(handle.dir, { selectedNodeId: 'missing-id' });
    expect(emptyAst.mode).toBe('virgin');
    expect(emptyAst.incomingCallers).toEqual([]);

    // Non-object graph.json (array) & non-numeric diff_coverage fallback
    writeRel(handle.dir, 'graphify-out/graph.json', JSON.stringify([1, 2]));
    expect(loadAstGraph(handle.dir).mode).toBe('degraded');
    writeRel(
      handle.dir,
      '.agents/artifacts/pr_verdict_attestation.json',
      JSON.stringify({ diff_coverage: { status: 'PASS', line_coverage_pct: 'bad' } })
    );
    expect(loadWorkspaceState(handle.dir).attestation?.diff_coverage.line_coverage_pct).toBeNull();
  });

  it('ignores .agents/artifacts/mutation_summary.json during forensic discovery (I8)', () => {
    const handle = createTempWorkspaces();
    try {
      writeRel(
        handle.dir,
        '.agents/artifacts/mutation_summary.json',
        JSON.stringify({
          schema_version: '1.0',
          generated_at_utc: '2026-12-16T12:00:00Z',
          mutation_mode: 'incremental',
          mutation_msi_pct: 88.5,
          min_msi_pct: 80,
          status: 'PASSED',
          escalation_reasons: [],
          scope_files: ['src/calc.ts'],
          changed_production_files: ['src/calc.ts'],
          direct_caller_files: [],
          direct_callers_count: 0,
        })
      );
      const diagValid = loadSessionForensics(handle.dir);
      expect(diagValid.mode).toBe('virgin');
      expect(diagValid.warnings).toEqual([]);

      // Even a malformed mutation_summary.json must never trigger degraded forensics
      writeRel(handle.dir, '.agents/artifacts/mutation_summary.json', '{ corrupt');
      const diagCorrupt = loadSessionForensics(handle.dir);
      expect(diagCorrupt.mode).toBe('virgin');
      expect(diagCorrupt.warnings).toEqual([]);
    } finally {
      handle.cleanup();
    }
  });
});
