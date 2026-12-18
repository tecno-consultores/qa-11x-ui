// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Read-only Day-1 Brownfield SARIF baseline loader & partitioner (SPEC-UI-V110 REQ-001).

import type {
  SarifBaselineStatus,
  SarifBaselineSummary,
  SarifFindingItem,
} from '../../shared/contracts.js';
import {
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readStringField,
  redactSensitiveText,
} from '../security.js';

export const SARIF_BASELINE_REL = '.agents/sarif-baseline.json';

const BASELINE_SCHEMA_VERSION = '1.0';
const HEX64_RE = /^[0-9a-f]{64}$/;
const MAX_TTL_MS = 90 * 86_400 * 1000;
const FORBIDDEN_RULES = new Set(['SEC-03', 'SEC-04', 'SEC-06', 'SEC-10', 'OPS-SEC-001']);
const FORBIDDEN_SECRET_PREFIXES: readonly string[] = ['GITLEAKS', 'TRUFFLEHOG'];

export interface BaselineEntryRecord {
  readonly fingerprint: string;
  readonly ruleId: string;
  readonly severity: string;
  readonly expiresAtMs: number;
  readonly forbidden: boolean;
  readonly ttlInvalid: boolean;
}

export interface LoadedSarifBaseline {
  readonly present: boolean;
  readonly entries: ReadonlyMap<string, BaselineEntryRecord>;
  readonly warnings: readonly string[];
}

export interface PartitionedSarifResult {
  readonly findings: readonly SarifFindingItem[];
  readonly summary: SarifBaselineSummary;
  readonly warnings: readonly string[];
}

function matchesForbiddenRuleToken(token: string): boolean {
  if (FORBIDDEN_RULES.has(token)) {
    return true;
  }
  return FORBIDDEN_SECRET_PREFIXES.some((prefix) => token.startsWith(prefix));
}

function extractBaseRuleToken(normRule: string): string {
  const colonIdx = normRule.lastIndexOf(':');
  return colonIdx >= 0 ? normRule.slice(colonIdx + 1) : normRule;
}

export function isForbiddenBaselineRuleOrSeverity(ruleId: string, severity: string): boolean {
  if (severity.trim().toUpperCase() === 'CRITICAL') {
    return true;
  }
  const normRule = ruleId.trim().toUpperCase();
  const baseRule = extractBaseRuleToken(normRule);
  return matchesForbiddenRuleToken(normRule) || matchesForbiddenRuleToken(baseRule);
}

function isForbiddenSecretEngine(engine: string): boolean {
  const normEngine = engine.trim().toUpperCase();
  return FORBIDDEN_SECRET_PREFIXES.some((prefix) => normEngine.startsWith(prefix));
}

function isInvalidTtlRange(createdMs: number, expiresMs: number): boolean {
  if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs)) {
    return true;
  }
  const delta = expiresMs - createdMs;
  return delta <= 0 || delta > MAX_TTL_MS;
}

function parseBaselineEntry(raw: unknown): BaselineEntryRecord | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const fingerprint = readStringField(raw, 'fingerprint', '').trim().toLowerCase();
  const ruleId = readStringField(raw, 'rule_id', '').trim();
  const severity = readStringField(raw, 'severity', '').trim().toUpperCase();
  if (!HEX64_RE.test(fingerprint) || !ruleId || !severity) {
    return null;
  }
  const createdMs = Date.parse(readStringField(raw, 'created_at', ''));
  const expiresMs = Date.parse(readStringField(raw, 'expires_at', ''));
  return {
    fingerprint,
    ruleId,
    severity,
    expiresAtMs: expiresMs,
    forbidden: isForbiddenBaselineRuleOrSeverity(ruleId, severity),
    ttlInvalid: isInvalidTtlRange(createdMs, expiresMs),
  };
}

function emitEntryWarnings(invalidCount: number, forbiddenCount: number, warnings: string[]): void {
  if (invalidCount > 0) {
    warnings.push(`${SARIF_BASELINE_REL}: Ignored ${invalidCount} malformed baseline entry(ies).`);
  }
  if (forbiddenCount > 0) {
    warnings.push(
      `${SARIF_BASELINE_REL}: Detected ${forbiddenCount} forbidden CRITICAL/SEC-*/secret entry(ies).`
    );
  }
}

function ingestBaselineEntries(
  rawEntries: readonly unknown[],
  warnings: string[]
): Map<string, BaselineEntryRecord> {
  const map = new Map<string, BaselineEntryRecord>();
  let invalidCount = 0;
  let forbiddenCount = 0;
  for (const raw of rawEntries) {
    const parsed = parseBaselineEntry(raw);
    if (!parsed) {
      invalidCount += 1;
      continue;
    }
    forbiddenCount += parsed.forbidden ? 1 : 0;
    map.set(parsed.fingerprint, parsed);
  }
  emitEntryWarnings(invalidCount, forbiddenCount, warnings);
  return map;
}

function parseBaselineDocument(content: string): LoadedSarifBaseline {
  const parsed = parseJsonSafe(content);
  if (!parsed.ok) {
    return {
      present: false,
      entries: new Map(),
      warnings: [`${SARIF_BASELINE_REL}: ${redactSensitiveText(parsed.message)}`],
    };
  }
  if (
    !isPlainRecord(parsed.value) ||
    parsed.value.schema_version !== BASELINE_SCHEMA_VERSION ||
    !Array.isArray(parsed.value.entries)
  ) {
    return {
      present: false,
      entries: new Map(),
      warnings: [
        `${SARIF_BASELINE_REL}: Invalid SARIF baseline document (expected schema_version "1.0" and entries array).`,
      ],
    };
  }
  const warnings: string[] = [];
  const entries = ingestBaselineEntries(parsed.value.entries, warnings);
  return { present: true, entries, warnings };
}

export function loadSarifBaseline(workspaceRoot: string): LoadedSarifBaseline {
  const fileRes = readContainedTextFile(workspaceRoot, SARIF_BASELINE_REL);
  if (!fileRes.ok) {
    if (fileRes.reason === 'missing') {
      return { present: false, entries: new Map(), warnings: [] };
    }
    return {
      present: false,
      entries: new Map(),
      warnings: [`${SARIF_BASELINE_REL}: ${redactSensitiveText(fileRes.message)}`],
    };
  }
  return parseBaselineDocument(fileRes.content);
}

function isEntryExpired(entry: BaselineEntryRecord, nowMs: number): boolean {
  return entry.ttlInvalid || entry.expiresAtMs <= nowMs;
}

function isFindingForbidden(finding: SarifFindingItem, entry: BaselineEntryRecord): boolean {
  return (
    entry.forbidden ||
    isForbiddenBaselineRuleOrSeverity(finding.ruleId, finding.severity) ||
    isForbiddenSecretEngine(finding.engine)
  );
}

function classifyFinding(
  finding: SarifFindingItem,
  entry: BaselineEntryRecord | undefined,
  nowMs: number
): SarifBaselineStatus {
  if (!entry) {
    return 'active';
  }
  if (isFindingForbidden(finding, entry)) {
    return 'forbidden';
  }
  return isEntryExpired(entry, nowMs) ? 'expired' : 'baselined';
}

interface BaselineCounters {
  activeCount: number;
  baselinedCount: number;
  expiredCount: number;
  forbiddenCount: number;
  unwarnedForbiddenCount: number;
}

function recordForbiddenCounter(counters: BaselineCounters, unwarned: boolean): void {
  counters.forbiddenCount += 1;
  if (unwarned) {
    counters.unwarnedForbiddenCount += 1;
  }
}

function incrementCounter(
  counters: BaselineCounters,
  status: SarifBaselineStatus,
  unwarnedForbidden: boolean
): void {
  if (status === 'baselined') {
    counters.baselinedCount += 1;
    return;
  }
  if (status === 'expired') {
    counters.expiredCount += 1;
    return;
  }
  if (status === 'forbidden') {
    recordForbiddenCounter(counters, unwarnedForbidden);
    return;
  }
  counters.activeCount += 1;
}

function isUnwarnedForbidden(
  status: SarifBaselineStatus,
  entry: BaselineEntryRecord | undefined
): boolean {
  return status === 'forbidden' && entry !== undefined && !entry.forbidden;
}

function annotateFinding(
  item: SarifFindingItem,
  entries: ReadonlyMap<string, BaselineEntryRecord>,
  nowMs: number,
  counters: BaselineCounters
): SarifFindingItem {
  if (item.suppressed) {
    return item;
  }
  const entry = item.fingerprint ? entries.get(item.fingerprint) : undefined;
  const status = classifyFinding(item, entry, nowMs);
  incrementCounter(counters, status, isUnwarnedForbidden(status, entry));
  return { ...item, baselineStatus: status };
}

function buildUnwarnedForbiddenWarnings(count: number): string[] {
  if (count === 0) {
    return [];
  }
  return [
    `${SARIF_BASELINE_REL}: Rejected ${count} forbidden CRITICAL/SEC-*/secret finding(s) matched by fingerprint.`,
  ];
}

export function applySarifBaseline(
  findings: readonly SarifFindingItem[],
  baseline: LoadedSarifBaseline,
  nowMs: number = Date.now()
): PartitionedSarifResult {
  if (!baseline.present) {
    return {
      findings,
      summary: {
        present: false,
        activeCount: 0,
        baselinedCount: 0,
        expiredCount: 0,
        forbiddenCount: 0,
      },
      warnings: [],
    };
  }
  const counters: BaselineCounters = {
    activeCount: 0,
    baselinedCount: 0,
    expiredCount: 0,
    forbiddenCount: 0,
    unwarnedForbiddenCount: 0,
  };
  const { entries } = baseline;
  const annotated = findings.map((item) => annotateFinding(item, entries, nowMs, counters));
  return {
    findings: annotated,
    summary: {
      present: true,
      activeCount: counters.activeCount,
      baselinedCount: counters.baselinedCount,
      expiredCount: counters.expiredCount,
      forbiddenCount: counters.forbiddenCount,
    },
    warnings: buildUnwarnedForbiddenWarnings(counters.unwarnedForbiddenCount),
  };
}
