// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadAstGraph } from '../../src/server/readers/astGraphReader.js';
import { loadSessionForensics } from '../../src/server/readers/forensicsReader.js';
import { loadSarifSummary } from '../../src/server/readers/sarifReader.js';
import { loadWorkspaceState } from '../../src/server/readers/workspaceReader.js';
import {
  createTempWorkspaces,
  populateDegradedWorkspace,
  populateNominalWorkspace,
  type TempWorkspaceHandle,
} from '../helpers/trimodalFixtures.js';

let handle: TempWorkspaceHandle | null = null;

afterEach(() => {
  handle?.cleanup();
  handle = null;
});

function writeRel(baseDir: string, rel: string, content: string): void {
  const full = path.join(baseDir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

describe('Read-only artifact readers — Trimodal (Virgin / Nominal / Degraded)', () => {
  it('handles Virgin empty workspaces cleanly with zero warnings', () => {
    handle = createTempWorkspaces();
    const ws = loadWorkspaceState(handle.dir);
    expect(ws.mode).toBe('virgin');
    expect(ws.warnings).toEqual([]);
    expect(ws.config).toBeNull();
    expect(ws.checkpoint).toBeNull();
    expect(ws.attestation).toBeNull();
    expect(ws.breakerHealth.hasData).toBe(false);

    const ast = loadAstGraph(handle.dir);
    expect(ast.mode).toBe('virgin');
    expect(ast.nodes).toEqual([]);

    const diag = loadSessionForensics(handle.dir);
    expect(diag.mode).toBe('virgin');
    expect(diag.findings).toEqual([]);

    const sarif = loadSarifSummary(handle.dir);
    expect(sarif.mode).toBe('virgin');
    expect(sarif.filesScanned).toEqual([]);
    expect(sarif.qaIgnoreCount).toBe(0);
  });

  it('parses Nominal workspace artifacts accurately across all 4 panels', () => {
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
    expect(ws.attestation?.hmac_sha256).toBe('cafebabe0987654321');
    expect(ws.activeTaskPreview).toContain('S3-TESTS');

    const ast = loadAstGraph(handle.dir, { selectedNodeId: 'n1' });
    expect(ast.mode).toBe('nominal');
    expect(ast.totalNodes).toBe(3);
    expect(ast.incomingCallers.map((n) => n.id)).toEqual(['n3']);
    expect(ast.outgoingCallees.map((n) => n.id)).toEqual(['n2']);

    const astFiltered = loadAstGraph(handle.dir, { query: 'workspaceReader' });
    expect(astFiltered.nodes).toHaveLength(1);
    expect(astFiltered.nodes[0]?.id).toBe('n2');

    const diag = loadSessionForensics(handle.dir);
    expect(diag.mode).toBe('nominal');
    expect(diag.skillTimeline).toHaveLength(1);
    expect(diag.tokenAndTurnStats.tool_calls).toBe(9);
    expect(diag.findings).toHaveLength(2);

    const diagExplicit = loadSessionForensics(
      handle.dir,
      '.agents/artifacts/diagnose-session-2026.json'
    );
    expect(diagExplicit.mode).toBe('nominal');
    expect(diagExplicit.totalFindings).toBe(2);

    const sarif = loadSarifSummary(handle.dir);
    expect(sarif.mode).toBe('nominal');
    expect(sarif.severityCounts.CRITICAL).toBe(1);
    expect(sarif.suppressionsCount).toBe(1);
    expect(sarif.qaIgnoreCount).toBe(2);
    expect(sarif.findings).toHaveLength(2);

    const sarifFiltered = loadSarifSummary(handle.dir, {
      severity: 'CRITICAL',
      query: 'handler',
      page: 1,
      pageSize: 1,
    });
    expect(sarifFiltered.totalFindings).toBe(1);
    expect(sarifFiltered.findings[0]?.ruleId).toBe('R-CRIT');
  });

  it('handles Degraded workspaces: corrupt JSON, SEC-PATH-01 symlink, SEC-06 redaction, giant graph truncation', () => {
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
    expect(sarif.warnings[0]).toContain('Invalid SARIF');

    writeRel(handle.dir, 'graphify-out/graph.json', '{ bad');
    const brokenAst = loadAstGraph(handle.dir);
    expect(brokenAst.mode).toBe('degraded');
    expect(brokenAst.warnings[0]).toContain('Invalid AST graph');
  });

  it('covers edge schemas across certify_state, AST malformed links, forensics discovery, and SARIF severities', () => {
    handle = createTempWorkspaces();

    // WorkspaceReader edge cases: multiple sessions, FAIL stage, empty runs, non-record entries, symlink ACTIVE_TASK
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
            updated_at: '2026-12-13T12:00:00Z',
            stage_runs: {
              lint: [{ fingerprints: ['x1'], recorded_at: '2026-12-13T11:00:00Z' }],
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

    // Empty sessions map
    writeRel(handle.dir, '.agents/.cache/certify_state.json', JSON.stringify({ sessions: {} }));
    expect(loadWorkspaceState(handle.dir).breakerHealth.hasData).toBe(false);

    // AST edge cases: malformed nodes/links, duplicate edges, empty graph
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
    const astEdge = loadAstGraph(handle.dir, { maxNodes: Number.NaN });
    expect(astEdge.nodes).toHaveLength(1);
    expect(astEdge.edges).toHaveLength(2);

    // AST symlink file -> degraded
    const outsideGraph = path.join(handle.outsideDir, 'g.json');
    fs.writeFileSync(outsideGraph, '{}', 'utf8');
    fs.unlinkSync(path.join(handle.dir, 'graphify-out', 'graph.json'));
    fs.symlinkSync(outsideGraph, path.join(handle.dir, 'graphify-out', 'graph.json'));
    expect(loadAstGraph(handle.dir).mode).toBe('degraded');

    // Forensics edge cases: corrupt candidate + non-diagnosis JSON + explicit corrupt report + malformed items
    writeRel(handle.dir, '.agents/artifacts/other.json', JSON.stringify({ hello: 'world' }));
    writeRel(handle.dir, '.agents/artifacts/session-broken.json', '{ bad');
    expect(loadSessionForensics(handle.dir).mode).toBe('degraded');
    expect(loadSessionForensics(handle.dir, '.agents/artifacts/other.json').mode).toBe('degraded');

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

    // SARIF edge cases: numeric CVSS (7.5 HIGH, 5.0 MEDIUM, 2.0 LOW), explicit severity, note/error levels, rejected suppression, missing runs, nested subdir scan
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

    // Additional forensics fallback branches: missing token_and_turn_stats & non-array findings + symlink artifact
    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-minimal.json',
      JSON.stringify({ findings: [] })
    );
    const minDiag = loadSessionForensics(handle.dir, '.agents/artifacts/diagnose-minimal.json');
    expect(minDiag.tokenAndTurnStats.total_events).toBe(0);
    expect(minDiag.skillTimeline).toEqual([]);

    writeRel(
      handle.dir,
      '.agents/artifacts/diagnose-stats-only.json',
      JSON.stringify({ token_and_turn_stats: { total_events: 1 } })
    );
    const statsOnlyDiag = loadSessionForensics(
      handle.dir,
      '.agents/artifacts/diagnose-stats-only.json'
    );
    expect(statsOnlyDiag.findings).toEqual([]);
    expect(statsOnlyDiag.tokenAndTurnStats.top_tools).toEqual([]);

    // Workspace config non-numeric schemaVersion + certify_state session without runs/stage_runs
    writeRel(handle.dir, '.qa-11x.json', JSON.stringify({ schemaVersion: 'v3', stacks: 'bad' }));
    writeRel(
      handle.dir,
      '.agents/.cache/certify_state.json',
      JSON.stringify({
        sessions: {
          'm:1': {
            updated_at: '2026-12-13T00:00:00Z',
            stage_runs: { unit: [{ recorded_at: '' }] },
          },
          'm:0': { updated_at: '2026-12-12T00:00:00Z' },
        },
      })
    );
    const edgeWs = loadWorkspaceState(handle.dir);
    expect(edgeWs.config?.schemaVersion).toBeNull();
    expect(edgeWs.config?.stacks).toEqual([]);
    expect(edgeWs.certifyStages[0]?.activeCount).toBe(0);

    // SARIF non-array runs, non-array results, and severity mismatch filtering
    writeRel(handle.dir, '.agents/artifacts/no-runs.sarif', JSON.stringify({ version: '2.1.0' }));
    writeRel(
      handle.dir,
      '.agents/artifacts/bad-results.sarif',
      JSON.stringify({ version: '2.1.0', runs: [{ tool: {}, results: 'invalid' }] })
    );
    const sarifNoRuns = loadSarifSummary(handle.dir, { severity: 'CRITICAL' });
    expect(sarifNoRuns.warnings.some((w) => w.includes('Invalid SARIF'))).toBe(true);
    expect(sarifNoRuns.totalFindings).toBe(0);

    // Forensics non-object JSON array candidate, unreadable symlink candidate & symlinked .agents/artifacts dir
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
      expect(res.warnings.length).toBeGreaterThanOrEqual(1);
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

    // AST fallback property names, duplicate adjacency & non-string/non-record endpoint id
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

    // Empty AST graph (0 nodes) returns virgin mode
    writeRel(handle.dir, 'graphify-out/graph.json', JSON.stringify({ nodes: [], links: [] }));
    const emptyAst = loadAstGraph(handle.dir, { selectedNodeId: 'missing-id' });
    expect(emptyAst.mode).toBe('virgin');
    expect(emptyAst.incomingCallers).toEqual([]);
  });
});
