// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import type {
  AstGraphPayload,
  SarifSummaryPayload,
  SessionForensicsPayload,
  StudioTab,
  WorkspaceStatePayload,
} from '../../shared/contracts.js';

export interface StandaloneStudioSnapshot {
  readonly initialTab?: StudioTab;
  readonly workspace: WorkspaceStatePayload;
  readonly ast: AstGraphPayload;
  readonly forensics: SessionForensicsPayload;
  readonly sarif: SarifSummaryPayload;
}

declare global {
  interface Window {
    __QA11X_STANDALONE_SNAPSHOT__?: StandaloneStudioSnapshot;
  }
}

export function createDefaultStandaloneSnapshot(): StandaloneStudioSnapshot {
  const workspace: WorkspaceStatePayload = {
    workspaceName: 'qa-11x-ui-preview',
    workspacePath: '/workspace/qa-11x-ui-preview',
    mode: 'nominal',
    loadedAt: '2026-12-14T12:00:00Z',
    warnings: [],
    config: {
      schemaVersion: 3,
      tier: 'enterprise',
      tierConfirmedByUser: true,
      stacks: ['node-backend', 'vue3'],
      lang: 'auto',
    },
    checkpoint: {
      schema_version: '1.0',
      status: 'IN_PROGRESS',
      updated_at: '2026-12-14T11:58:00Z',
      branch: 'main',
      base_sha: 'a1b2c3d',
      task_id: 'QA11X-STUDIO-DEMO',
      active_step: 'S4-VERIFY-UI',
      intent_140chars: 'Certificar la interfaz interactiva solo-lectura de QA-11X Studio.',
      completed_steps: ['S1-SCHEMA', 'S2-SECURITY', 'S3-SERVER'],
      planned_steps: ['S4-VERIFY-UI', 'S5-CERTIFY'],
      last_script_run: {
        cmd: 'make qa-unit',
        exit_code: 0,
        timestamp: '2026-12-14T11:57:00Z',
        summary_1line: '[PASS] Vitest coverage 98.4% lines / 96.2% branches',
      },
    },
    activeTaskPreview: '# Active Task\n- [x] S1-SCHEMA\n- [ ] S4-VERIFY-UI',
    breakerHealth: {
      hasData: true,
      blocked: false,
      maxStreak: 0,
      totalOscillations: 0,
      activeFindingsCount: 0,
      sessionKey: 'main:a1b2c3d',
    },
    certifyStages: [
      {
        stage: 'lint',
        status: 'PASS',
        activeCount: 0,
        maxStreak: 0,
        oscillations: 0,
        lastRecordedAt: '2026-12-14T11:55:00Z',
      },
      {
        stage: 'unit',
        status: 'PASS',
        activeCount: 0,
        maxStreak: 0,
        oscillations: 0,
        lastRecordedAt: '2026-12-14T11:57:00Z',
      },
      {
        stage: 'e2e',
        status: 'PASS',
        activeCount: 0,
        maxStreak: 0,
        oscillations: 0,
        lastRecordedAt: '2026-12-14T11:58:00Z',
      },
    ],
    attestation: {
      verdict: 'APTO PARA MERGE',
      risk_level: 'BAJO',
      generated_at_utc: '2026-12-14T11:59:00Z',
      git_head_sha: 'a1b2c3d4e5f6',
      git_tree_sha: 'f6e5d4c3b2a1',
      worktree_clean: true,
      manifest_sha256: null,
      diff_coverage: {
        status: 'PASS',
        line_coverage_pct: 98.4,
        branch_coverage_pct: 96.2,
      },
      release_gate: {
        decision: 'GO',
        scope: 'full',
      },
      breaker_health: {
        blocked: false,
        max_streak: 0,
        total_oscillations: 0,
      },
      blocking_reasons: [],
      attestation_sha256: '4b8f12c9a0e3d17f89c3b6a4e2f1098d7c6b5a4e3d2c1b0a9f8e7d6c5b4a3210',
      integrity: 'valid',
    },
    ciGateResult: null,
    mutationSummary: {
      mode: 'incremental',
      msiPct: 91.5,
      status: 'PASSED',
      scopeFilesCount: 3,
    },
    cosignSidecar: {
      present: true,
      validBundle: true,
      bundlePath: '.agents/artifacts/pr_verdict_attestation.json.cosign.bundle',
    },
  };

  const ID_CREATE_SERVER = 'fn:studioServer:createStudioServer';
  const ID_RESOLVE_ROOT = 'fn:security:resolveWorkspaceRoot';
  const FILE_SECURITY = 'src/server/security.ts';

  const nodes = [
    {
      id: ID_CREATE_SERVER,
      label: 'createStudioServer',
      sourceFile: 'src/server/studioServer.ts',
      sourceLocation: 'src/server/studioServer.ts:210',
      kind: 'function',
      community: 0,
      inDegree: 1,
      outDegree: 2,
    },
    {
      id: 'fn:index:main',
      label: 'main',
      sourceFile: 'src/server/index.ts',
      sourceLocation: 'src/server/index.ts:62',
      kind: 'function',
      community: 0,
      inDegree: 0,
      outDegree: 1,
    },
    {
      id: ID_RESOLVE_ROOT,
      label: 'resolveWorkspaceRoot',
      sourceFile: FILE_SECURITY,
      sourceLocation: 'src/server/security.ts:141',
      kind: 'function',
      community: 1,
      inDegree: 1,
      outDegree: 1,
    },
    {
      id: 'fn:workspaceReader:loadWorkspaceState',
      label: 'loadWorkspaceState',
      sourceFile: 'src/server/readers/workspaceReader.ts',
      sourceLocation: 'src/server/readers/workspaceReader.ts:241',
      kind: 'function',
      community: 2,
      inDegree: 1,
      outDegree: 0,
    },
    {
      id: 'fn:security:isPathContained',
      label: 'isPathContained',
      sourceFile: FILE_SECURITY,
      sourceLocation: 'src/server/security.ts:95',
      kind: 'function',
      community: 1,
      inDegree: 1,
      outDegree: 0,
    },
  ];

  const edges = [
    {
      source: 'fn:index:main',
      target: ID_CREATE_SERVER,
      relation: 'calls',
    },
    {
      source: ID_CREATE_SERVER,
      target: ID_RESOLVE_ROOT,
      relation: 'calls',
    },
    {
      source: ID_CREATE_SERVER,
      target: 'fn:workspaceReader:loadWorkspaceState',
      relation: 'calls',
    },
    {
      source: ID_RESOLVE_ROOT,
      target: 'fn:security:isPathContained',
      relation: 'calls',
    },
  ];

  const ast: AstGraphPayload = {
    workspaceName: workspace.workspaceName,
    mode: 'nominal',
    warnings: [],
    totalNodes: nodes.length,
    totalEdges: edges.length,
    truncated: false,
    maxNodes: 150,
    page: 1,
    pageSize: 150,
    totalPages: 1,
    hopDepth: 1,
    query: '',
    nodes,
    edges,
    selectedNodeId: nodes[0].id,
    incomingCallers: [nodes[1]],
    outgoingCallees: [nodes[2], nodes[3]],
    incomingImpactIds: [nodes[1].id],
    outgoingImpactIds: [nodes[2].id, nodes[3].id],
    cycleNodeIds: [],
    cycleEdges: [],
    boundaryViolations: [],
    hasBoundariesConfig: false,
  };

  const forensics: SessionForensicsPayload = {
    workspaceName: workspace.workspaceName,
    mode: 'nominal',
    warnings: [],
    sourceFile: '.agents/.cache/forensics/case.json',
    schemaVersion: '1.0.0',
    redactLevel: 'evidence',
    transcriptPath: 'session-demo.jsonl',
    skillTimeline: [
      { skill: 'qa-11x-architect', citation: 'session-demo.jsonl:4' },
      { skill: 'refactoring-ui', citation: 'session-demo.jsonl:19' },
      { skill: 'graphify-ast-navigator', citation: 'session-demo.jsonl:31' },
    ],
    tokenAndTurnStats: {
      total_events: 48,
      tool_calls: 19,
      approx_tokens: 14200,
      top_tools: [
        { tool: 'read_file', count: 7 },
        { tool: 'run_ephemeral_qa', count: 4 },
        { tool: 'inspect_ast_blast_radius', count: 3 },
        { tool: 'audit_security_stig_owasp', count: 2 },
      ],
    },
    dimensionsSummary: {
      skill_timeline: 3,
      rule_zero_violations: 0,
      repeated_work: 1,
      token_and_turn_stats: 1,
      plan_and_evidence_gaps: 0,
    },
    findings: [
      {
        dimension: 'skill_timeline',
        severity: 'INFO',
        citation: 'session-demo.jsonl:4',
        lineNumber: 4,
        message: "Skill 'qa-11x-architect' referenced or loaded.",
      },
      {
        dimension: 'repeated_work',
        severity: 'MEDIUM',
        citation: 'session-demo.jsonl:27',
        lineNumber: 27,
        message: "Redundant re-read of 'src/server/security.ts' (2+ reads in session).",
      },
      {
        dimension: 'token_and_turn_stats',
        severity: 'INFO',
        citation: 'session-demo.jsonl:48',
        lineNumber: 48,
        message: 'Session stats: 48 events, 19 tool calls, ~14200 tokens.',
      },
    ],
    totalFindings: 3,
    truncated: false,
  };

  const sarif: SarifSummaryPayload = {
    workspaceName: workspace.workspaceName,
    mode: 'nominal',
    warnings: [],
    filesScanned: ['.agents/.cache/sarif/semgrep-demo.sarif'],
    severityCounts: {
      CRITICAL: 0,
      HIGH: 1,
      MEDIUM: 1,
      LOW: 1,
    },
    suppressionsCount: 1,
    qaIgnoreCount: 1,
    qaIgnoreScanTruncated: false,
    page: 1,
    pageSize: 50,
    totalFindings: 4,
    totalPages: 1,
    findings: [
      {
        ruleId: 'SEC-PATH-01',
        severity: 'HIGH',
        engine: 'semgrep',
        file: FILE_SECURITY,
        line: 148,
        message: 'Verify realpath containment on all dynamic workspace paths.',
        suppressed: false,
        baselineStatus: 'active',
        codeFlows: [
          {
            message: 'Untrusted workspace path reaches filesystem read',
            steps: [
              {
                file: 'src/server/studioServer.ts',
                line: 214,
                message: 'Workspace query parameter received',
              },
              {
                file: FILE_SECURITY,
                line: 148,
                message: 'Normalized path verified by resolveContainedFile',
              },
            ],
          },
        ],
      },
      {
        ruleId: 'UI-11X-01',
        severity: 'MEDIUM',
        engine: 'qa-11x',
        file: 'src/app/StudioApp.vue',
        line: 84,
        message: 'Ensure in-flow footer layout preserves full vertical viewport.',
        suppressed: false,
        baselineStatus: 'baselined',
      },
      {
        ruleId: 'INFO-001',
        severity: 'LOW',
        engine: 'trivy',
        file: 'docker-compose.qa.yml',
        line: 12,
        message: 'Pinned multi-arch digest verified.',
        suppressed: false,
        baselineStatus: 'expired',
      },
      {
        ruleId: 'SEC-06-DEMO',
        severity: 'LOW',
        engine: 'semgrep',
        file: 'tests/fixtures/redaction.ts',
        line: 10,
        message: 'Synthetic fixture token suppressed via qa-11x-ignore.',
        suppressed: true,
      },
    ],
    baseline: {
      present: true,
      activeCount: 1,
      baselinedCount: 1,
      expiredCount: 1,
      forbiddenCount: 0,
    },
  };

  return { initialTab: 'gates', workspace, ast, forensics, sarif };
}
