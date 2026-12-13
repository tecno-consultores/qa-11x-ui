// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as path from 'node:path';
import type {
  BreakerHealthSummary,
  CertifyStageSummary,
  LastScriptRunSummary,
  PrVerdictAttestationSummary,
  SessionCheckpointSummary,
  WorkspaceConfigSummary,
  WorkspaceMode,
  WorkspaceStatePayload,
} from '../../shared/contracts.js';
import {
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readNumberField,
  readStringField,
  readStringList,
  redactSensitiveText,
} from '../security.js';

const QA_CONFIG_REL = '.qa-11x.json';
const CHECKPOINT_REL = '.agents/.cache/session_checkpoint.json';
const ACTIVE_TASK_REL = '.agents/ACTIVE_TASK.md';
const CERTIFY_STATE_REL = '.agents/.cache/certify_state.json';
const ATTESTATION_REL = '.agents/artifacts/pr_verdict_attestation.json';
const MAX_ACTIVE_TASK_BYTES = 64 * 1024;
const MAX_ACTIVE_TASK_LINES = 40;
const MAX_BREAKER_STREAK = 3;

interface ReadJsonOutcome {
  readonly data: Record<string, unknown> | null;
  readonly present: boolean;
  readonly degraded: boolean;
}

function asRecord(value: unknown): Record<string, unknown> {
  return isPlainRecord(value) ? value : {};
}

function readOptionalJsonObject(
  workspaceRoot: string,
  relPath: string,
  warnings: string[]
): ReadJsonOutcome {
  const fileRes = readContainedTextFile(workspaceRoot, relPath);
  if (!fileRes.ok) {
    if (fileRes.reason === 'missing') {
      return { data: null, present: false, degraded: false };
    }
    warnings.push(`${relPath}: ${fileRes.message}`);
    return { data: null, present: true, degraded: true };
  }
  const parsed = parseJsonSafe(fileRes.content);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    warnings.push(`${relPath}: Invalid JSON object.`);
    return { data: null, present: true, degraded: true };
  }
  return { data: parsed.value, present: true, degraded: false };
}

function parseWorkspaceConfig(raw: Record<string, unknown> | null): WorkspaceConfigSummary | null {
  if (!raw) {
    return null;
  }
  const rawSchema = raw.schemaVersion;
  return {
    schemaVersion: typeof rawSchema === 'number' && Number.isFinite(rawSchema) ? rawSchema : null,
    tier: readStringField(raw, 'tier', 'standard'),
    tierConfirmedByUser: raw.tierConfirmedByUser === true,
    stacks: readStringList(raw, 'stacks'),
    lang: readStringField(raw, 'lang', 'auto'),
  };
}

function parseLastScriptRun(raw: unknown): LastScriptRunSummary | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  return {
    cmd: readStringField(raw, 'cmd', 'unknown'),
    exit_code: readNumberField(raw, 'exit_code', 0),
    timestamp: readStringField(raw, 'timestamp', ''),
    summary_1line: readStringField(raw, 'summary_1line', ''),
  };
}

function parseCheckpoint(raw: Record<string, unknown> | null): SessionCheckpointSummary | null {
  if (!raw) {
    return null;
  }
  const rawStatus = readStringField(raw, 'status', 'IN_PROGRESS');
  const status = rawStatus === 'CERTIFIED_CLEAN' ? 'CERTIFIED_CLEAN' : 'IN_PROGRESS';
  const specPath = readStringField(raw, 'spec_path', '');
  return {
    schema_version: readStringField(raw, 'schema_version', '1.0'),
    status,
    updated_at: readStringField(raw, 'updated_at', ''),
    branch: readStringField(raw, 'branch', 'unknown'),
    base_sha: readStringField(raw, 'base_sha', 'none'),
    task_id: readStringField(raw, 'task_id', 'TASK-11X'),
    active_step: readStringField(raw, 'active_step', 'N/A'),
    intent_140chars: readStringField(raw, 'intent_140chars', ''),
    completed_steps: readStringList(raw, 'completed_steps'),
    planned_steps: readStringList(raw, 'planned_steps'),
    ...(specPath ? { spec_path: specPath } : {}),
    last_script_run: parseLastScriptRun(raw.last_script_run),
  };
}

function parseAttestation(raw: Record<string, unknown> | null): PrVerdictAttestationSummary | null {
  if (!raw) {
    return null;
  }
  const diffRaw = asRecord(raw.diff_coverage);
  const gateRaw = asRecord(raw.release_gate);
  const brRaw = asRecord(raw.breaker_health);
  const hmac = readStringField(raw, 'hmac_sha256', '');
  return {
    verdict: readStringField(raw, 'verdict', 'DESCONOCIDO'),
    risk_level: readStringField(raw, 'risk_level', 'MEDIO'),
    generated_at_utc: readStringField(raw, 'generated_at_utc', ''),
    git_head_sha: readStringField(raw, 'git_head_sha', ''),
    git_tree_sha: readStringField(raw, 'git_tree_sha', ''),
    worktree_clean: raw.worktree_clean === true,
    diff_coverage: {
      status: readStringField(diffRaw, 'status', 'N/A'),
      line_coverage_pct: readNumberField(diffRaw, 'line_coverage_pct', 0),
      branch_coverage_pct: readNumberField(diffRaw, 'branch_coverage_pct', 0),
    },
    release_gate: {
      decision: readStringField(gateRaw, 'decision', 'UNKNOWN'),
      scope: readStringField(gateRaw, 'scope', 'smoke'),
    },
    breaker_health: {
      blocked: brRaw.blocked === true,
      max_streak: readNumberField(brRaw, 'max_streak', 0),
      total_oscillations: readNumberField(brRaw, 'total_oscillations', 0),
    },
    blocking_reasons: readStringList(raw, 'blocking_reasons'),
    attestation_sha256: readStringField(raw, 'attestation_sha256', ''),
    ...(hmac ? { hmac_sha256: hmac } : {}),
  };
}

interface SessionCandidate {
  readonly key: string;
  readonly entry: Record<string, unknown>;
  readonly updatedAt: string;
}

function selectLatestSession(sessions: Record<string, unknown>): SessionCandidate | null {
  const candidates: SessionCandidate[] = [];
  for (const key of Object.keys(sessions).sort((a, b) => a.localeCompare(b))) {
    const val = sessions[key];
    if (isPlainRecord(val)) {
      candidates.push({ key, entry: val, updatedAt: readStringField(val, 'updated_at', '') });
    }
  }
  candidates.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.key.localeCompare(a.key));
  return candidates[0] ?? null;
}

function parseRunRecord(latest: Record<string, unknown>): {
  readonly activeCount: number;
  readonly lastRecordedAt: string | null;
} {
  const count = Array.isArray(latest.fingerprints) ? latest.fingerprints.length : 0;
  const recorded = readStringField(latest, 'recorded_at', '');
  return { activeCount: count, lastRecordedAt: recorded || null };
}

function extractLatestRunInfo(rawRuns: unknown): {
  readonly activeCount: number;
  readonly lastRecordedAt: string | null;
} {
  if (!Array.isArray(rawRuns) || rawRuns.length === 0) {
    return { activeCount: 0, lastRecordedAt: null };
  }
  const latest: unknown = rawRuns[rawRuns.length - 1];
  return isPlainRecord(latest) ? parseRunRecord(latest) : { activeCount: 0, lastRecordedAt: null };
}

function resolveStageStatus(
  activeCount: number,
  streak: number,
  oscillations: number
): 'PASS' | 'FAIL' | 'BLOCKED' {
  if (streak >= MAX_BREAKER_STREAK || oscillations >= 1) {
    return 'BLOCKED';
  }
  return activeCount > 0 ? 'FAIL' : 'PASS';
}

function buildStageSummaries(
  entry: Record<string, unknown>,
  stageRuns: Record<string, unknown>
): CertifyStageSummary[] {
  const streaks = asRecord(entry.streaks);
  const oscillations = asRecord(entry.oscillations);
  return Object.keys(stageRuns)
    .sort((a, b) => a.localeCompare(b))
    .map((stage) => {
      const latest = extractLatestRunInfo(stageRuns[stage]);
      const stageStreak = readNumberField(streaks, stage, 0);
      const stageOsc = readNumberField(oscillations, stage, 0);
      return {
        stage: redactSensitiveText(stage),
        status: resolveStageStatus(latest.activeCount, stageStreak, stageOsc),
        activeCount: latest.activeCount,
        maxStreak: stageStreak,
        oscillations: stageOsc,
        lastRecordedAt: latest.lastRecordedAt,
      };
    });
}

function summarizeCertifyStages(
  sessionKey: string,
  stages: readonly CertifyStageSummary[]
): BreakerHealthSummary {
  let maxStreak = 0;
  let totalOscillations = 0;
  let activeFindingsCount = 0;
  for (const item of stages) {
    maxStreak = Math.max(maxStreak, item.maxStreak);
    totalOscillations += item.oscillations;
    activeFindingsCount += item.activeCount;
  }
  const blocked =
    maxStreak >= MAX_BREAKER_STREAK || totalOscillations >= 1 || activeFindingsCount > 0;
  return {
    hasData: stages.length > 0,
    blocked,
    maxStreak,
    totalOscillations,
    activeFindingsCount,
    sessionKey: redactSensitiveText(sessionKey),
  };
}

function resolveSessionStageMap(entry: Record<string, unknown>): Record<string, unknown> {
  if (isPlainRecord(entry.stage_runs)) {
    return entry.stage_runs;
  }
  return Array.isArray(entry.runs) ? { qa: entry.runs } : {};
}

function emptyBreakerHealth(): BreakerHealthSummary {
  return {
    hasData: false,
    blocked: false,
    maxStreak: 0,
    totalOscillations: 0,
    activeFindingsCount: 0,
    sessionKey: null,
  };
}

function parseCertifyState(raw: Record<string, unknown> | null): {
  readonly stages: readonly CertifyStageSummary[];
  readonly breaker: BreakerHealthSummary;
} {
  if (!raw || !isPlainRecord(raw.sessions)) {
    return { stages: [], breaker: emptyBreakerHealth() };
  }
  const selected = selectLatestSession(raw.sessions);
  if (!selected) {
    return { stages: [], breaker: emptyBreakerHealth() };
  }
  const stages = buildStageSummaries(selected.entry, resolveSessionStageMap(selected.entry));
  return { stages, breaker: summarizeCertifyStages(selected.key, stages) };
}

function readActiveTaskPreview(
  workspaceRoot: string,
  warnings: string[]
): { readonly preview: string | null; readonly present: boolean; readonly degraded: boolean } {
  const res = readContainedTextFile(workspaceRoot, ACTIVE_TASK_REL, MAX_ACTIVE_TASK_BYTES);
  if (!res.ok) {
    if (res.reason === 'missing') {
      return { preview: null, present: false, degraded: false };
    }
    warnings.push(`${ACTIVE_TASK_REL}: ${res.message}`);
    return { preview: null, present: true, degraded: true };
  }
  const lines = redactSensitiveText(res.content).split(/\r?\n/).slice(0, MAX_ACTIVE_TASK_LINES);
  return { preview: lines.join('\n').trim(), present: true, degraded: false };
}

function resolveWorkspaceMode(
  outcomes: ReadonlyArray<{ readonly present: boolean; readonly degraded: boolean }>
): WorkspaceMode {
  if (outcomes.some((item) => item.degraded)) {
    return 'degraded';
  }
  return outcomes.some((item) => item.present) ? 'nominal' : 'virgin';
}

export function loadWorkspaceState(workspaceRoot: string): WorkspaceStatePayload {
  const warnings: string[] = [];
  const cfgRes = readOptionalJsonObject(workspaceRoot, QA_CONFIG_REL, warnings);
  const cpRes = readOptionalJsonObject(workspaceRoot, CHECKPOINT_REL, warnings);
  const certRes = readOptionalJsonObject(workspaceRoot, CERTIFY_STATE_REL, warnings);
  const attRes = readOptionalJsonObject(workspaceRoot, ATTESTATION_REL, warnings);
  const activeRes = readActiveTaskPreview(workspaceRoot, warnings);
  const certParsed = parseCertifyState(certRes.data);

  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    workspacePath: redactSensitiveText(workspaceRoot),
    mode: resolveWorkspaceMode([cfgRes, cpRes, certRes, attRes, activeRes]),
    loadedAt: new Date().toISOString(),
    warnings,
    config: parseWorkspaceConfig(cfgRes.data),
    checkpoint: parseCheckpoint(cpRes.data),
    activeTaskPreview: activeRes.preview,
    breakerHealth: certParsed.breaker,
    certifyStages: certParsed.stages,
    attestation: parseAttestation(attRes.data),
  };
}
