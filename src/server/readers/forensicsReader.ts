// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  FORENSIC_DIMENSIONS,
  type ForensicDimension,
  type ForensicFindingItem,
  type ForensicSeverity,
  type SessionForensicsPayload,
  type SkillTimelineItem,
  type TokenAndTurnStatsSummary,
  type WorkspaceMode,
} from '../../shared/contracts.js';
import {
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readNumberField,
  readStringField,
  redactSensitiveText,
  resolveContainedFile,
} from '../security.js';

const ARTIFACTS_REL_DIR = '.agents/artifacts';
const MAX_FORENSIC_FINDINGS = 500;
const VALID_DIMENSIONS = new Set<string>(FORENSIC_DIMENSIONS);
const VALID_SEVERITIES = new Set<string>(['INFO', 'MEDIUM', 'HIGH']);

function emptyDimensionsSummary(): Record<ForensicDimension, number> {
  return {
    skill_timeline: 0,
    rule_zero_violations: 0,
    repeated_work: 0,
    token_and_turn_stats: 0,
    plan_and_evidence_gaps: 0,
  };
}

function emptyTokenStats(): TokenAndTurnStatsSummary {
  return { total_events: 0, tool_calls: 0, approx_tokens: 0, top_tools: [] };
}

function buildEmptyForensics(
  workspaceRoot: string,
  mode: WorkspaceMode,
  warnings: readonly string[],
  sourceFile: string | null = null
): SessionForensicsPayload {
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode,
    warnings,
    sourceFile,
    transcriptPath: null,
    skillTimeline: [],
    tokenAndTurnStats: emptyTokenStats(),
    dimensionsSummary: emptyDimensionsSummary(),
    findings: [],
    totalFindings: 0,
    truncated: false,
  };
}

function scoreCandidateFilename(fileName: string): number {
  const lower = fileName.toLowerCase();
  if (lower.includes('diagnose') || lower.includes('forensic')) {
    return 2;
  }
  return lower.includes('session') ? 1 : 0;
}

function listArtifactJsonCandidates(workspaceRoot: string): string[] {
  let artifactsAbs: string;
  try {
    artifactsAbs = resolveContainedFile(workspaceRoot, ARTIFACTS_REL_DIR);
  } catch {
    return [];
  }
  if (!fs.existsSync(artifactsAbs) || !fs.statSync(artifactsAbs).isDirectory()) {
    return [];
  }
  const jsonFiles = fs
    .readdirSync(artifactsAbs, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        !entry.isSymbolicLink() &&
        entry.name.endsWith('.json') &&
        entry.name !== 'pr_verdict_attestation.json'
    )
    .map((entry) => ({
      rel: `${ARTIFACTS_REL_DIR}/${entry.name}`,
      score: scoreCandidateFilename(entry.name),
      mtime: fs.statSync(path.join(artifactsAbs, entry.name)).mtimeMs,
    }));
  jsonFiles.sort((a, b) => b.score - a.score || b.mtime - a.mtime || a.rel.localeCompare(b.rel));
  return jsonFiles.map((item) => item.rel);
}

function isDiagnosisReportObject(value: unknown): value is Record<string, unknown> {
  if (!isPlainRecord(value)) {
    return false;
  }
  return isPlainRecord(value.token_and_turn_stats) || Array.isArray(value.findings);
}

function parseTopTools(raw: unknown): Array<{ readonly tool: string; readonly count: number }> {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: Array<{ readonly tool: string; readonly count: number }> = [];
  for (const item of raw) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const tool = readStringField(item, 'tool', '');
    if (tool) {
      out.push({ tool, count: readNumberField(item, 'count', 0) });
    }
  }
  return out.slice(0, 12);
}

function parseTokenStats(raw: unknown): TokenAndTurnStatsSummary {
  if (!isPlainRecord(raw)) {
    return emptyTokenStats();
  }
  return {
    total_events: readNumberField(raw, 'total_events', 0),
    tool_calls: readNumberField(raw, 'tool_calls', 0),
    approx_tokens: readNumberField(raw, 'approx_tokens', 0),
    top_tools: parseTopTools(raw.top_tools),
  };
}

function parseSkillTimeline(raw: unknown): SkillTimelineItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: SkillTimelineItem[] = [];
  for (const entry of raw) {
    if (!isPlainRecord(entry)) {
      continue;
    }
    const skill = readStringField(entry, 'skill', '');
    if (skill) {
      items.push({ skill, citation: readStringField(entry, 'citation', 'unknown:1') });
    }
  }
  return items;
}

function parseFindingItem(raw: unknown): ForensicFindingItem | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const rawDim = readStringField(raw, 'dimension', 'plan_and_evidence_gaps');
  const dimension: ForensicDimension = VALID_DIMENSIONS.has(rawDim)
    ? (rawDim as ForensicDimension)
    : 'plan_and_evidence_gaps';
  const rawSev = readStringField(raw, 'severity', 'INFO').toUpperCase();
  const severity: ForensicSeverity = VALID_SEVERITIES.has(rawSev)
    ? (rawSev as ForensicSeverity)
    : 'INFO';
  return {
    dimension,
    severity,
    citation: readStringField(raw, 'citation', 'unknown:1'),
    lineNumber: Math.max(1, Math.trunc(readNumberField(raw, 'lineNumber', 1))),
    message: readStringField(raw, 'message', ''),
  };
}

function parseFindings(raw: unknown): ForensicFindingItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const list: ForensicFindingItem[] = [];
  for (const item of raw) {
    const parsed = parseFindingItem(item);
    if (parsed) {
      list.push(parsed);
    }
  }
  return list;
}

function buildDimensionsSummary(
  rawSummary: unknown,
  findings: readonly ForensicFindingItem[]
): Record<ForensicDimension, number> {
  const counts = emptyDimensionsSummary();
  if (isPlainRecord(rawSummary)) {
    for (const dim of FORENSIC_DIMENSIONS) {
      counts[dim] = readNumberField(rawSummary, dim, 0);
    }
    return counts;
  }
  for (const item of findings) {
    counts[item.dimension] += 1;
  }
  return counts;
}

function buildLoadedForensics(
  workspaceRoot: string,
  sourceRel: string,
  rawObj: Record<string, unknown>
): SessionForensicsPayload {
  const allFindings = parseFindings(rawObj.findings);
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: 'nominal',
    warnings: [],
    sourceFile: redactSensitiveText(sourceRel),
    transcriptPath: readStringField(rawObj, 'transcript_path', '') || null,
    skillTimeline: parseSkillTimeline(rawObj.skill_timeline),
    tokenAndTurnStats: parseTokenStats(rawObj.token_and_turn_stats),
    dimensionsSummary: buildDimensionsSummary(rawObj.dimensions_summary, allFindings),
    findings: allFindings.slice(0, MAX_FORENSIC_FINDINGS),
    totalFindings: allFindings.length,
    truncated: allFindings.length > MAX_FORENSIC_FINDINGS,
  };
}

function loadExplicitReport(workspaceRoot: string, reportPath: string): SessionForensicsPayload {
  const readRes = readContainedTextFile(workspaceRoot, reportPath);
  if (!readRes.ok) {
    const mode: WorkspaceMode = readRes.reason === 'missing' ? 'virgin' : 'degraded';
    return buildEmptyForensics(
      workspaceRoot,
      mode,
      [`${redactSensitiveText(reportPath)}: ${readRes.message}`],
      redactSensitiveText(reportPath)
    );
  }
  const parsed = parseJsonSafe(readRes.content);
  if (!parsed.ok || !isDiagnosisReportObject(parsed.value)) {
    return buildEmptyForensics(
      workspaceRoot,
      'degraded',
      [`${redactSensitiveText(reportPath)}: Invalid diagnose-session JSON report.`],
      redactSensitiveText(reportPath)
    );
  }
  return buildLoadedForensics(workspaceRoot, reportPath, parsed.value);
}

function tryLoadCandidateReport(
  workspaceRoot: string,
  rel: string,
  warnings: string[]
): SessionForensicsPayload | null {
  const res = readContainedTextFile(workspaceRoot, rel);
  if (!res.ok) {
    warnings.push(`${rel}: ${res.message}`);
    return null;
  }
  const parsed = parseJsonSafe(res.content);
  if (!parsed.ok) {
    warnings.push(`${rel}: Invalid JSON syntax.`);
    return null;
  }
  return isDiagnosisReportObject(parsed.value)
    ? buildLoadedForensics(workspaceRoot, rel, parsed.value)
    : null;
}

function discoverWorkspaceForensics(workspaceRoot: string): SessionForensicsPayload {
  const warnings: string[] = [];
  for (const rel of listArtifactJsonCandidates(workspaceRoot)) {
    const loaded = tryLoadCandidateReport(workspaceRoot, rel, warnings);
    if (loaded) {
      return loaded;
    }
  }
  return buildEmptyForensics(workspaceRoot, warnings.length > 0 ? 'degraded' : 'virgin', warnings);
}

export function loadSessionForensics(
  workspaceRoot: string,
  reportPath?: string
): SessionForensicsPayload {
  const trimmed = reportPath ? reportPath.trim() : '';
  if (trimmed.length > 0) {
    return loadExplicitReport(workspaceRoot, trimmed);
  }
  return discoverWorkspaceForensics(workspaceRoot);
}
