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

const FORENSICS_CASE_REL = '.agents/.cache/forensics/case.json';
const FORENSICS_CACHE_DIR = '.agents/.cache/forensics';
const ARTIFACTS_REL_DIR = '.agents/artifacts';
const EXCLUDED_ARTIFACTS = new Set([
  'pr_verdict_attestation.json',
  'ci_gate_result.json',
  'mutation_summary.json',
]);
const MAX_FORENSIC_FINDINGS = 500;
const VALID_DIMENSIONS = new Set<string>(FORENSIC_DIMENSIONS);
const VALID_SEVERITIES = new Set<string>(['INFO', 'MEDIUM', 'HIGH']);

interface UnwrappedReport {
  readonly report: Record<string, unknown>;
  readonly schemaVersion: string | null;
  readonly redactLevel: string | null;
}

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
    schemaVersion: null,
    redactLevel: null,
    transcriptPath: null,
    skillTimeline: [],
    tokenAndTurnStats: emptyTokenStats(),
    dimensionsSummary: emptyDimensionsSummary(),
    findings: [],
    totalFindings: 0,
    truncated: false,
  };
}

function scoreCandidateFilename(fileName: string, dirPriority: number): number {
  const lower = fileName.toLowerCase();
  if (lower === 'case.json') {
    return dirPriority + 4;
  }
  if (lower.includes('diagnose') || lower.includes('forensic')) {
    return dirPriority + 2;
  }
  return dirPriority + (lower.includes('session') ? 1 : 0);
}

function isEligibleJsonEntry(entry: fs.Dirent): boolean {
  return (
    entry.isFile() &&
    !entry.isSymbolicLink() &&
    entry.name.endsWith('.json') &&
    !EXCLUDED_ARTIFACTS.has(entry.name)
  );
}

interface CandidateMeta {
  readonly rel: string;
  readonly score: number;
  readonly mtime: number;
}

function collectDirCandidates(
  workspaceRoot: string,
  relDir: string,
  dirPriority: number
): CandidateMeta[] {
  let dirAbs: string;
  try {
    dirAbs = resolveContainedFile(workspaceRoot, relDir);
  } catch {
    return [];
  }
  if (!fs.existsSync(dirAbs) || !fs.statSync(dirAbs).isDirectory()) {
    return [];
  }
  return fs
    .readdirSync(dirAbs, { withFileTypes: true })
    .filter(isEligibleJsonEntry)
    .map((entry) => ({
      rel: `${relDir}/${entry.name}`,
      score: scoreCandidateFilename(entry.name, dirPriority),
      mtime: fs.statSync(path.join(dirAbs, entry.name)).mtimeMs,
    }));
}

function listForensicsCandidates(workspaceRoot: string): string[] {
  const all = [
    ...collectDirCandidates(workspaceRoot, FORENSICS_CACHE_DIR, 10),
    ...collectDirCandidates(workspaceRoot, ARTIFACTS_REL_DIR, 0),
  ];
  all.sort((a, b) => b.score - a.score || b.mtime - a.mtime || a.rel.localeCompare(b.rel));
  return all.map((item) => item.rel);
}

function isDiagnosisReportObject(value: unknown): value is Record<string, unknown> {
  if (!isPlainRecord(value)) {
    return false;
  }
  return isPlainRecord(value.token_and_turn_stats) || Array.isArray(value.findings);
}

function extractEnvelopeMetadata(raw: Record<string, unknown>): {
  readonly schemaVersion: string | null;
  readonly redactLevel: string | null;
} {
  return {
    schemaVersion: readStringField(raw, 'schema_version', '') || null,
    redactLevel: readStringField(raw, 'redact', '') || null,
  };
}

function unwrapDiagnosisPayload(raw: unknown): UnwrappedReport | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  if (isDiagnosisReportObject(raw.report)) {
    const meta = extractEnvelopeMetadata(raw);
    return { report: raw.report, schemaVersion: meta.schemaVersion, redactLevel: meta.redactLevel };
  }
  return isDiagnosisReportObject(raw)
    ? { report: raw, schemaVersion: null, redactLevel: null }
    : null;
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
  unwrapped: UnwrappedReport
): SessionForensicsPayload {
  const { report, schemaVersion, redactLevel } = unwrapped;
  const allFindings = parseFindings(report.findings);
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: 'nominal',
    warnings: [],
    sourceFile: redactSensitiveText(sourceRel),
    schemaVersion,
    redactLevel,
    transcriptPath: readStringField(report, 'transcript_path', '') || null,
    skillTimeline: parseSkillTimeline(report.skill_timeline),
    tokenAndTurnStats: parseTokenStats(report.token_and_turn_stats),
    dimensionsSummary: buildDimensionsSummary(report.dimensions_summary, allFindings),
    findings: allFindings.slice(0, MAX_FORENSIC_FINDINGS),
    totalFindings: allFindings.length,
    truncated: allFindings.length > MAX_FORENSIC_FINDINGS,
  };
}

function parseExplicitForensicsContent(
  workspaceRoot: string,
  reportPath: string,
  content: string
): SessionForensicsPayload {
  const safeRel = redactSensitiveText(reportPath);
  const parsed = parseJsonSafe(content);
  if (!parsed.ok) {
    return buildEmptyForensics(
      workspaceRoot,
      'degraded',
      [`${safeRel}: ${parsed.message}`],
      safeRel
    );
  }
  const unwrapped = unwrapDiagnosisPayload(parsed.value);
  if (!unwrapped) {
    return buildEmptyForensics(
      workspaceRoot,
      'degraded',
      [`${safeRel}: Invalid diagnose-session JSON report.`],
      safeRel
    );
  }
  return buildLoadedForensics(workspaceRoot, reportPath, unwrapped);
}

function loadExplicitReport(workspaceRoot: string, reportPath: string): SessionForensicsPayload {
  const readRes = readContainedTextFile(workspaceRoot, reportPath);
  if (!readRes.ok) {
    const mode: WorkspaceMode = readRes.reason === 'missing' ? 'virgin' : 'degraded';
    const safeRel = redactSensitiveText(reportPath);
    return buildEmptyForensics(workspaceRoot, mode, [`${safeRel}: ${readRes.message}`], safeRel);
  }
  return parseExplicitForensicsContent(workspaceRoot, reportPath, readRes.content);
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
    warnings.push(`${rel}: ${parsed.message}`);
    return null;
  }
  const unwrapped = unwrapDiagnosisPayload(parsed.value);
  return unwrapped ? buildLoadedForensics(workspaceRoot, rel, unwrapped) : null;
}

function discoverWorkspaceForensics(workspaceRoot: string): SessionForensicsPayload {
  const warnings: string[] = [];
  const candidates = listForensicsCandidates(workspaceRoot);
  for (const rel of candidates) {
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

export const DEFAULT_FORENSICS_CASE_REL = FORENSICS_CASE_REL;
