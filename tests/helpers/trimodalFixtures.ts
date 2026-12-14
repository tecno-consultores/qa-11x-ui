// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { canonicalizeJsonExcludingKeys } from '../../src/server/jsonStrict.js';

export interface TempWorkspaceHandle {
  readonly dir: string;
  readonly outsideDir: string;
  readonly cleanup: () => void;
}

function writeFileEnsure(baseDir: string, relPath: string, content: string): void {
  const full = path.join(baseDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

export function sealAttestationJson(
  corePayload: Record<string, unknown>,
  hmacKey?: string
): string {
  const rawCore = JSON.stringify(corePayload);
  const canonical = canonicalizeJsonExcludingKeys(rawCore, ['attestation_sha256', 'hmac_sha256']);
  if (!canonical) {
    throw new Error('Unable to canonicalize fixture attestation payload.');
  }
  const attestationSha = crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
  const sealed: Record<string, unknown> = {
    ...corePayload,
    attestation_sha256: attestationSha,
  };
  if (hmacKey) {
    sealed.hmac_sha256 = crypto
      .createHmac('sha256', hmacKey)
      .update(canonical, 'utf8')
      .digest('hex');
  }
  return JSON.stringify(sealed);
}

export function createTempWorkspaces(): TempWorkspaceHandle {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-ui-test-'));
  const dir = path.join(parent, 'workspace');
  const outsideDir = path.join(parent, 'outside');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(outsideDir, { recursive: true });
  return {
    dir,
    outsideDir,
    cleanup: () => {
      fs.rmSync(parent, { recursive: true, force: true });
    },
  };
}

export function populateNominalWorkspace(dir: string): void {
  writeFileEnsure(
    dir,
    '.qa-11x.json',
    JSON.stringify({
      schemaVersion: 3,
      tier: 'standard',
      tierConfirmedByUser: true,
      lang: 'auto',
      stacks: ['node-backend', 'vue3'],
    })
  );

  writeFileEnsure(
    dir,
    '.agents/.cache/session_checkpoint.json',
    JSON.stringify({
      schema_version: '1.0',
      status: 'IN_PROGRESS',
      updated_at: '2026-12-14T10:00:00Z',
      git_available: true,
      branch: 'main',
      base_sha: 'abc1234',
      task_id: 'TASK-NOMINAL-01',
      active_step: 'S3-TESTS',
      intent_140chars: 'Run nominal certification checks cleanly',
      completed_steps: ['S1-INIT', 'S2-IMPL'],
      planned_steps: ['S3-TESTS', 'S4-CERTIFY'],
      spec_path: 'docs/specs/studio.spec.md',
      last_script_run: {
        cmd: 'make qa-unit',
        exit_code: 0,
        timestamp: '2026-12-14T09:59:00Z',
        summary_1line: '[PASS] 100% unit tests passed',
      },
    })
  );

  writeFileEnsure(dir, '.agents/ACTIVE_TASK.md', '# Active Task\n- [x] S1-INIT\n- [ ] S3-TESTS\n');

  writeFileEnsure(
    dir,
    '.agents/.cache/certify_state.json',
    JSON.stringify({
      version: 2,
      sessions: {
        'main:abc1234': {
          updated_at: '2026-12-14T10:00:00Z',
          stage_runs: {
            lint: [{ recorded_at: '2026-12-14T09:55:00Z', fingerprints: [] }],
            unit: [{ recorded_at: '2026-12-14T09:58:00Z', fingerprints: [] }],
          },
          streaks: { lint: 0, unit: 0 },
          oscillations: { lint: 0, unit: 0 },
        },
      },
    })
  );

  writeFileEnsure(
    dir,
    '.agents/artifacts/pr_verdict_attestation.json',
    sealAttestationJson({
      schema_version: 1,
      generated_at_utc: '2026-12-14T10:01:00Z',
      git_head_sha: 'abc123456789',
      git_tree_sha: '987654321abc987654321abc987654321abc9876',
      worktree_clean: true,
      manifest_sha256: null,
      verdict: 'APTO PARA MERGE',
      risk_level: 'BAJO',
      changed_files: ['src/server/security.ts'],
      ast_dependents: [],
      qa_evidence_stages: ['lint', 'unit'],
      diff_coverage: { status: 'PASS', line_coverage_pct: 98.5, branch_coverage_pct: 96.0 },
      release_gate: { decision: 'GO', scope: 'full' },
      breaker_health: { blocked: false, max_streak: 0, total_oscillations: 0 },
      blocking_reasons: [],
    })
  );

  writeFileEnsure(
    dir,
    '.agents/artifacts/ci_gate_result.json',
    JSON.stringify({
      schema_version: '1.0.0',
      provider: 'gitlab',
      tier: 'enterprise',
      lang: 'auto',
      blast_plan_tier: 'LOW',
      estimated_savings_pct: 35,
      graph: 'ready',
      skipped_gates: 0,
      sarif_path: '.agents/.cache/sarif/semgrep.sarif',
      verdict_sha: 'aabbccddeeff',
      exports: '.agents/artifacts/sarif-summary.md',
      verdict: 'PASS',
      exit_code: 0,
    })
  );

  writeFileEnsure(
    dir,
    'graphify-out/graph.json',
    JSON.stringify({
      nodes: [
        {
          id: 'n1',
          label: 'createStudioServer',
          source_file: 'src/server/studioServer.ts',
          source_location: 'src/server/studioServer.ts:10',
          kind: 'function',
          community: 0,
        },
        {
          id: 'n2',
          label: 'loadWorkspaceState',
          source_file: 'src/server/readers/workspaceReader.ts',
          source_location: 'src/server/readers/workspaceReader.ts:20',
          kind: 'function',
          community: 1,
        },
        {
          id: 'n3',
          label: 'mainEntry',
          source_file: 'src/server/index.ts',
          source_location: 'src/server/index.ts:5',
          kind: 'function',
          community: 0,
        },
      ],
      links: [
        { source: 'n3', target: 'n1', relation: 'calls' },
        { source: { id: 'n1' }, target: { id: 'n2' }, relation: 'calls' },
      ],
    })
  );

  writeFileEnsure(
    dir,
    '.agents/.cache/forensics/case.json',
    JSON.stringify({
      schema_version: '1.0.0',
      redact: 'evidence',
      report: {
        transcript_path: 'session.jsonl',
        skill_timeline: [{ skill: 'qa-11x-architect', citation: 'session.jsonl:2' }],
        token_and_turn_stats: {
          total_events: 24,
          tool_calls: 9,
          approx_tokens: 4100,
          top_tools: [
            { tool: 'read_file', count: 5 },
            { tool: 'run_ephemeral_qa', count: 4 },
          ],
        },
        dimensions_summary: {
          skill_timeline: 1,
          rule_zero_violations: 0,
          repeated_work: 1,
          token_and_turn_stats: 1,
          plan_and_evidence_gaps: 0,
        },
        findings: [
          {
            dimension: 'skill_timeline',
            severity: 'INFO',
            citation: 'session.jsonl:2',
            lineNumber: 2,
            message: "Skill 'qa-11x-architect' loaded.",
          },
          {
            dimension: 'repeated_work',
            severity: 'MEDIUM',
            citation: 'session.jsonl:15',
            lineNumber: 15,
            message: 'Redundant read of src/server/security.ts',
          },
        ],
      },
    })
  );

  writeFileEnsure(
    dir,
    '.agents/.cache/sarif/semgrep.sarif',
    JSON.stringify({
      version: '2.1.0',
      runs: [
        {
          tool: {
            driver: {
              name: 'Semgrep',
              rules: [
                {
                  id: 'R-CRIT',
                  properties: { 'security-severity': '9.4' },
                },
                {
                  id: 'R-MED',
                  defaultConfiguration: { level: 'warning' },
                },
              ],
            },
          },
          results: [
            {
              ruleId: 'R-CRIT',
              level: 'error',
              message: { text: 'Critical injection risk in handler' },
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: { uri: 'file://src/handler.ts' },
                    region: { startLine: 42 },
                  },
                },
              ],
            },
            {
              ruleId: 'R-MED',
              message: { text: 'Suppressed finding with qa-11x-ignore justification' },
              suppressions: [
                { status: 'accepted', justification: 'qa-11x-ignore: ADR-001 verified' },
              ],
              locations: [
                {
                  physicalLocation: {
                    artifactLocation: { uri: 'src/util.ts' },
                    region: { startLine: 9 },
                  },
                },
              ],
            },
          ],
        },
      ],
    })
  );

  writeFileEnsure(
    dir,
    'src/sample.ts',
    '// qa-11x-ignore SEC-01: read-only fixture marker for suppression counter\nexport const ok = true;\n'
  );
}

export function populateDegradedWorkspace(dir: string, outsideDir: string): void {
  const secretFile = path.join(outsideDir, 'secret.json');
  fs.writeFileSync(secretFile, '{"leaked":true}', 'utf8');

  writeFileEnsure(dir, '.qa-11x.json', '{ corrupt json');
  fs.mkdirSync(path.join(dir, '.agents', '.cache'), { recursive: true });
  fs.symlinkSync(secretFile, path.join(dir, '.agents', '.cache', 'session_checkpoint.json'));

  writeFileEnsure(
    dir,
    '.agents/.cache/certify_state.json',
    JSON.stringify({
      version: 2,
      sessions: {
        'main:dead111': {
          updated_at: '2026-12-14T10:00:00Z',
          runs: [{ recorded_at: '2026-12-14T10:00:00Z', fingerprints: ['fp-1'] }],
          streaks: { qa: 3 },
          oscillations: { qa: 1 },
        },
      },
    })
  );

  const giantNodes = Array.from({ length: 300 }, (_, i) => ({
    id: `node-${i}`,
    label: `symbol_${i}`,
    source_file: `src/mod_${i % 10}.ts`,
    kind: 'function',
    community: i % 5,
  }));
  const giantLinks = Array.from({ length: 299 }, (_, i) => ({
    source: `node-${i}`,
    target: `node-${i + 1}`,
    relation: 'calls',
  }));
  writeFileEnsure(
    dir,
    'graphify-out/graph.json',
    JSON.stringify({ nodes: giantNodes, links: giantLinks })
  );

  writeFileEnsure(
    dir,
    '.agents/artifacts/diagnose-session-secret.json',
    JSON.stringify({
      transcript_path: 'leaked.jsonl',
      skill_timeline: [],
      token_and_turn_stats: { total_events: 2, tool_calls: 1, approx_tokens: 100, top_tools: [] },
      findings: [
        {
          dimension: 'rule_zero_violations',
          severity: 'HIGH',
          citation: 'leaked.jsonl:1',
          lineNumber: 1,
          message:
            'Token ghp_1234567890abcdefghij123456 and Bearer supersecrettoken12345 and user@example.com with sk-live-abcdef1234567890xyz',
        },
      ],
    })
  );

  writeFileEnsure(dir, '.agents/artifacts/broken.sarif', '{ invalid sarif');
}
