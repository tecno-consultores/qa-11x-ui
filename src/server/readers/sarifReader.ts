// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFAULT_SARIF_PAGE_SIZE,
  MAX_SARIF_PAGE_SIZE,
  type SarifFindingItem,
  type SarifSeverity,
  type SarifSummaryPayload,
  type WorkspaceMode,
} from '../../shared/contracts.js';
import {
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readFileNoFollow,
  readStringField,
  redactSensitiveText,
  resolveContainedFile,
} from '../security.js';
import { BoundedFileCache, computeFilesSignature } from './readerCache.js';
import { applySarifBaseline, loadSarifBaseline } from './sarifBaseline.js';

const SARIF_DIRS = ['.agents/artifacts', '.agents/.cache/sarif'] as const;
const IGNORED_SCAN_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'graphify-out',
  '.agents',
  'playwright-report',
  'test-results',
]);
const SOURCE_SCAN_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.py',
  '.go',
  '.rs',
  '.sh',
  '.yml',
  '.yaml',
]);
export const MAX_SOURCE_SCAN_FILES = 400;
const MAX_SOURCE_SCAN_BYTES = 512 * 1024;
const QA_IGNORE_MARKER = 'qa-11x-ignore';
const DIGITS_ONLY_RE = /^\d+$/;
const DECIMAL_WITH_DOT_RE = /^\d+\.\d*$/;
const LEADING_DOT_DEC_RE = /^\.\d+$/;
const EXPONENT_RE = /^[+-]?\d+$/;

interface ParsedRuleMeta {
  readonly id: string;
  readonly meta: RuleSeverityMeta;
}

interface ResultLocation {
  readonly file: string;
  readonly line: number;
}

interface SuppressionState {
  readonly suppressed: boolean;
  readonly hasQaIgnore: boolean;
}

interface IgnoreScanResult {
  readonly count: number;
  readonly truncated: boolean;
}

interface ParsedSarifRuns {
  readonly runs: unknown[] | null;
  readonly error: string | null;
}

interface SafePagination {
  readonly page: number;
  readonly pageSize: number;
}

export interface SarifQueryOptions {
  readonly severity?: SarifSeverity;
  readonly query?: string;
  readonly page?: number;
  readonly pageSize?: number;
  readonly nowMs?: number;
}

interface RuleSeverityMeta {
  readonly cvss?: number;
  readonly explicitSeverity?: SarifSeverity;
  readonly defaultLevel?: string;
}

interface ParsedRunAccumulator {
  readonly findings: SarifFindingItem[];
  readonly severityCounts: Record<SarifSeverity, number>;
  suppressionsCount: number;
  sarifQaIgnoreCount: number;
}

interface CachedSarifSnapshot {
  readonly filesScanned: readonly string[];
  readonly findings: readonly SarifFindingItem[];
  readonly severityCounts: Readonly<Record<SarifSeverity, number>>;
  readonly suppressionsCount: number;
  readonly sarifQaIgnoreCount: number;
  readonly warnings: readonly string[];
}

interface IgnoreScanState {
  readonly files: string[];
  truncated: boolean;
}

const sarifSnapshotCache = new BoundedFileCache<CachedSarifSnapshot>();

const VALID_SEV_MAP: Readonly<Record<string, SarifSeverity | undefined>> = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  INFO: 'LOW',
};

function asObj(value: unknown): Record<string, unknown> | null {
  return isPlainRecord(value) ? value : null;
}

function parseExplicitSeverity(raw: unknown): SarifSeverity | undefined {
  return typeof raw === 'string' ? VALID_SEV_MAP[raw.trim().toUpperCase()] : undefined;
}

function stripNumericSign(raw: string): string {
  const first = raw[0];
  return first === '+' || first === '-' ? raw.slice(1) : raw;
}

function isDecimalMantissa(raw: string | undefined): boolean {
  if (!raw) {
    return false;
  }
  const unsigned = stripNumericSign(raw);
  return (
    DIGITS_ONLY_RE.test(unsigned) ||
    DECIMAL_WITH_DOT_RE.test(unsigned) ||
    LEADING_DOT_DEC_RE.test(unsigned)
  );
}

function isValidExponent(exp: string | undefined): boolean {
  return exp === undefined || EXPONENT_RE.test(exp);
}

function isFiniteFloatLiteral(trimmed: string): boolean {
  const parts = trimmed.toLowerCase().split('e');
  if (parts.length > 2) {
    return false;
  }
  return isDecimalMantissa(parts[0]) && isValidExponent(parts[1]);
}

function parseFiniteStringNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!isFiniteFloatLiteral(trimmed)) {
    return undefined;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

function parseFiniteNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : undefined;
  }
  return typeof raw === 'string' ? parseFiniteStringNumber(raw) : undefined;
}

function mapCvssToSeverity(score: number): SarifSeverity {
  if (score >= 9.0) {
    return 'CRITICAL';
  }
  if (score >= 7.0) {
    return 'HIGH';
  }
  return score >= 4.0 ? 'MEDIUM' : 'LOW';
}

function mapLevelToSeverity(level: unknown): SarifSeverity {
  const norm = typeof level === 'string' ? level.trim().toLowerCase() : 'warning';
  if (norm === 'error') {
    return 'HIGH';
  }
  return norm === 'warning' ? 'MEDIUM' : 'LOW';
}

function getDriverRecord(runObj: Record<string, unknown>): Record<string, unknown> | null {
  const tool = asObj(runObj.tool);
  return tool ? asObj(tool.driver) : null;
}

function extractRuleMetaFields(
  props: Record<string, unknown> | null,
  defCfg: Record<string, unknown> | null
): RuleSeverityMeta {
  const cvssRaw = props ? props['security-severity'] : undefined;
  const sevRaw = props ? props.severity : undefined;
  const levelRaw = defCfg ? defCfg.level : undefined;
  return {
    cvss: parseFiniteNumber(cvssRaw),
    explicitSeverity: parseExplicitSeverity(sevRaw),
    defaultLevel: typeof levelRaw === 'string' ? levelRaw : undefined,
  };
}

function parseSingleRuleMeta(rule: unknown): ParsedRuleMeta | null {
  const obj = asObj(rule);
  if (!obj || typeof obj.id !== 'string') {
    return null;
  }
  return {
    id: obj.id,
    meta: extractRuleMetaFields(asObj(obj.properties), asObj(obj.defaultConfiguration)),
  };
}

function buildRuleMetaMap(runObj: Record<string, unknown>): Map<string, RuleSeverityMeta> {
  const map = new Map<string, RuleSeverityMeta>();
  const driver = getDriverRecord(runObj);
  const rules = driver && Array.isArray(driver.rules) ? driver.rules : [];
  for (const rule of rules) {
    const parsed = parseSingleRuleMeta(rule);
    if (parsed) {
      map.set(parsed.id, parsed.meta);
    }
  }
  return map;
}

function resolveResultPropsSeverity(props: Record<string, unknown> | null): SarifSeverity | null {
  if (!props) {
    return null;
  }
  const explicit = parseExplicitSeverity(props.severity);
  if (explicit) {
    return explicit;
  }
  const cvss = parseFiniteNumber(props['security-severity']);
  return cvss !== undefined ? mapCvssToSeverity(cvss) : null;
}

function resolveRuleMetaSeverity(meta: RuleSeverityMeta | undefined): SarifSeverity | null {
  if (!meta) {
    return null;
  }
  if (meta.explicitSeverity) {
    return meta.explicitSeverity;
  }
  return meta.cvss !== undefined ? mapCvssToSeverity(meta.cvss) : null;
}

// R6 unified precedence: result.properties.severity > result.properties["security-severity"] >
// rule.properties.severity > rule.properties["security-severity"] > result.level > rule.defaultConfiguration.level
function resolveResultSeverity(
  item: Record<string, unknown>,
  meta: RuleSeverityMeta | undefined
): SarifSeverity {
  const fromResult = resolveResultPropsSeverity(asObj(item.properties));
  if (fromResult) {
    return fromResult;
  }
  const fromRule = resolveRuleMetaSeverity(meta);
  if (fromRule) {
    return fromRule;
  }
  const rawLevel = readStringField(item, 'level', '');
  return mapLevelToSeverity(rawLevel || (meta ? meta.defaultLevel : undefined));
}

function readPhysicalLocation(item: Record<string, unknown>): Record<string, unknown> | null {
  const locs = Array.isArray(item.locations) ? item.locations : [];
  const first = asObj(locs[0]);
  return first ? asObj(first.physicalLocation) : null;
}

function readRegionStartLine(reg: Record<string, unknown> | null): number {
  const raw = reg ? reg.startLine : undefined;
  return typeof raw === 'number' && raw >= 1 ? Math.trunc(raw) : 1;
}

function extractResultLocation(item: Record<string, unknown>): ResultLocation {
  const phys = readPhysicalLocation(item);
  const art = phys ? asObj(phys.artifactLocation) : null;
  const reg = phys ? asObj(phys.region) : null;
  const uri = art ? readStringField(art, 'uri', 'unknown') : 'unknown';
  return { file: uri.replace(/^file:\/\//, ''), line: readRegionStartLine(reg) };
}

function isActiveSuppression(entry: Record<string, unknown>): boolean {
  return readStringField(entry, 'status', 'accepted').toLowerCase() !== 'rejected';
}

function hasQaIgnoreJustification(entry: Record<string, unknown>): boolean {
  return readStringField(entry, 'justification', '').toLowerCase().includes(QA_IGNORE_MARKER);
}

function inspectSuppressionState(rawSuppressions: unknown): SuppressionState {
  const list = Array.isArray(rawSuppressions) ? rawSuppressions : [];
  const records = list.map(asObj).filter((item): item is Record<string, unknown> => item !== null);
  const active = records.filter(isActiveSuppression);
  return {
    suppressed: active.length > 0,
    hasQaIgnore: active.some(hasQaIgnoreJustification),
  };
}

function resolveEngineName(runObj: Record<string, unknown>, fallbackName: string): string {
  const driver = getDriverRecord(runObj);
  const declared = driver ? readStringField(driver, 'name', '') : '';
  return declared || fallbackName;
}

function extractResultMessage(item: Record<string, unknown>, ruleId: string): string {
  const msg = asObj(item.message);
  const text = msg ? readStringField(msg, 'text', '') : '';
  return text || `SARIF finding (${ruleId})`;
}

function extractResultFingerprint(item: Record<string, unknown>): string | undefined {
  const partials = asObj(item.partialFingerprints);
  const rawHash = partials ? readStringField(partials, 'primaryLocationLineHash', '').trim() : '';
  return rawHash ? rawHash.toLowerCase() : undefined;
}

function recordSarifResult(
  rawItem: unknown,
  engine: string,
  ruleMap: ReadonlyMap<string, RuleSeverityMeta>,
  acc: ParsedRunAccumulator
): void {
  const item = asObj(rawItem);
  if (!item) {
    return;
  }
  const ruleId = readStringField(item, 'ruleId', 'unknown-rule');
  const severity = resolveResultSeverity(item, ruleMap.get(ruleId));
  const location = extractResultLocation(item);
  const sup = inspectSuppressionState(item.suppressions);
  const fingerprint = extractResultFingerprint(item);
  if (sup.suppressed) {
    acc.suppressionsCount += 1;
  } else {
    acc.severityCounts[severity] += 1;
  }
  acc.sarifQaIgnoreCount += sup.hasQaIgnore ? 1 : 0;
  acc.findings.push({
    ruleId,
    severity,
    engine,
    file: location.file,
    line: location.line,
    message: extractResultMessage(item, ruleId),
    suppressed: sup.suppressed,
    ...(fingerprint ? { fingerprint } : {}),
  });
}

function ingestSarifRun(
  runObj: Record<string, unknown>,
  fallbackEngine: string,
  acc: ParsedRunAccumulator
): void {
  const engine = resolveEngineName(runObj, fallbackEngine);
  const ruleMap = buildRuleMetaMap(runObj);
  const results = Array.isArray(runObj.results) ? runObj.results : [];
  for (const rawItem of results) {
    recordSarifResult(rawItem, engine, ruleMap, acc);
  }
}

function listSarifFilesInDir(workspaceRoot: string, relDir: string): string[] {
  try {
    const dirAbs = resolveContainedFile(workspaceRoot, relDir);
    if (!fs.existsSync(dirAbs) || !fs.statSync(dirAbs).isDirectory()) {
      return [];
    }
    return fs
      .readdirSync(dirAbs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.isSymbolicLink() && entry.name.endsWith('.sarif'))
      .map((entry) => `${relDir}/${entry.name}`);
  } catch {
    return [];
  }
}

function listSarifFiles(workspaceRoot: string): string[] {
  const files = SARIF_DIRS.flatMap((relDir) => listSarifFilesInDir(workspaceRoot, relDir));
  return files.sort((a, b) => a.localeCompare(b));
}

function countMarkerLinesInFile(absPath: string): number {
  const res = readFileNoFollow(absPath, MAX_SOURCE_SCAN_BYTES);
  if (!res.ok || !res.content.toLowerCase().includes(QA_IGNORE_MARKER)) {
    return 0;
  }
  const lines = res.content.split(/\r?\n/);
  return lines.filter((line) => line.toLowerCase().includes(QA_IGNORE_MARKER)).length;
}

function isCollectibleSourceFile(entry: fs.Dirent): boolean {
  return entry.isFile() && SOURCE_SCAN_EXTS.has(path.extname(entry.name));
}

function pushSourceFileOrTruncate(fullPath: string, state: IgnoreScanState): void {
  if (state.files.length >= MAX_SOURCE_SCAN_FILES) {
    state.truncated = true;
    return;
  }
  state.files.push(fullPath);
}

function processScanEntry(
  dirAbs: string,
  entry: fs.Dirent,
  state: IgnoreScanState,
  depth: number
): void {
  if (entry.isSymbolicLink()) {
    return;
  }
  const full = path.join(dirAbs, entry.name);
  if (entry.isDirectory() && !IGNORED_SCAN_DIRS.has(entry.name)) {
    collectSourceFilesForIgnoreScan(full, state, depth + 1);
    return;
  }
  if (isCollectibleSourceFile(entry)) {
    pushSourceFileOrTruncate(full, state);
  }
}

function collectSourceFilesForIgnoreScan(
  dirAbs: string,
  state: IgnoreScanState,
  depth: number
): void {
  if (depth > 6 || state.truncated) {
    return;
  }
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (state.truncated) {
      break;
    }
    processScanEntry(dirAbs, entry, state, depth);
  }
}

function countWorkspaceQaIgnores(workspaceRoot: string): IgnoreScanResult {
  const state: IgnoreScanState = { files: [], truncated: false };
  try {
    collectSourceFilesForIgnoreScan(workspaceRoot, state, 0);
  } catch {
    return { count: 0, truncated: false };
  }
  const count = state.files.reduce((sum, file) => sum + countMarkerLinesInFile(file), 0);
  return { count, truncated: state.truncated };
}

function parseSarifRuns(rawContent: string): ParsedSarifRuns {
  const parsed = parseJsonSafe(rawContent);
  if (!parsed.ok) {
    return { runs: null, error: parsed.message };
  }
  if (!isPlainRecord(parsed.value) || !Array.isArray(parsed.value.runs)) {
    return { runs: null, error: 'Invalid SARIF 2.1.0 document.' };
  }
  return { runs: parsed.value.runs, error: null };
}

function ingestParsedSarifRuns(
  runs: readonly unknown[],
  fallbackEngine: string,
  acc: ParsedRunAccumulator
): void {
  for (const run of runs) {
    const runObj = asObj(run);
    if (runObj) {
      ingestSarifRun(runObj, fallbackEngine, acc);
    }
  }
}

function ingestSarifFile(
  workspaceRoot: string,
  relFile: string,
  acc: ParsedRunAccumulator,
  warnings: string[]
): void {
  const res = readContainedTextFile(workspaceRoot, relFile);
  if (!res.ok) {
    warnings.push(`${relFile}: ${res.message}`);
    return;
  }
  const { runs, error } = parseSarifRuns(res.content);
  if (!runs) {
    warnings.push(`${relFile}: ${error ?? 'Invalid SARIF 2.1.0 document.'}`);
    return;
  }
  ingestParsedSarifRuns(runs, path.basename(relFile, '.sarif'), acc);
}

function loadCachedSarifSnapshot(workspaceRoot: string): CachedSarifSnapshot {
  const filesScanned = listSarifFiles(workspaceRoot);
  const sig = computeFilesSignature(workspaceRoot, filesScanned);
  const hit = sarifSnapshotCache.get(workspaceRoot, sig);
  if (hit) {
    return hit;
  }
  const warnings: string[] = [];
  const acc: ParsedRunAccumulator = {
    findings: [],
    severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
    suppressionsCount: 0,
    sarifQaIgnoreCount: 0,
  };
  for (const relFile of filesScanned) {
    ingestSarifFile(workspaceRoot, relFile, acc, warnings);
  }
  const snapshot: CachedSarifSnapshot = {
    filesScanned,
    findings: acc.findings,
    severityCounts: acc.severityCounts,
    suppressionsCount: acc.suppressionsCount,
    sarifQaIgnoreCount: acc.sarifQaIgnoreCount,
    warnings,
  };
  sarifSnapshotCache.set(workspaceRoot, sig, snapshot);
  return snapshot;
}

function matchesSarifFilter(
  item: SarifFindingItem,
  severity: SarifSeverity | undefined,
  needle: string
): boolean {
  if (severity && item.severity !== severity) {
    return false;
  }
  if (!needle) {
    return true;
  }
  const hay = `${item.ruleId} ${item.file} ${item.engine} ${item.message}`.toLowerCase();
  return hay.includes(needle);
}

function clampPagination(page?: number, pageSize?: number): SafePagination {
  const safeSize =
    typeof pageSize === 'number' && Number.isFinite(pageSize)
      ? Math.max(1, Math.min(MAX_SARIF_PAGE_SIZE, Math.trunc(pageSize)))
      : DEFAULT_SARIF_PAGE_SIZE;
  const safePage =
    typeof page === 'number' && Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1;
  return { page: safePage, pageSize: safeSize };
}

function resolveSarifMode(filesCount: number, warningsCount: number): WorkspaceMode {
  if (warningsCount > 0) {
    return 'degraded';
  }
  return filesCount > 0 ? 'nominal' : 'virgin';
}

export function clearSarifReaderCache(): void {
  sarifSnapshotCache.clear();
}

export function loadSarifSummary(
  workspaceRoot: string,
  options: SarifQueryOptions = {}
): SarifSummaryPayload {
  const snapshot = loadCachedSarifSnapshot(workspaceRoot);
  const baseline = loadSarifBaseline(workspaceRoot);
  const partitioned = applySarifBaseline(snapshot.findings, baseline, options.nowMs);
  const ignoreScan = countWorkspaceQaIgnores(workspaceRoot);
  const warnings = [...snapshot.warnings, ...baseline.warnings];
  if (ignoreScan.truncated) {
    warnings.push(
      `qa-11x-ignore source scan truncated at ${MAX_SOURCE_SCAN_FILES}-file cap (qaIgnoreScanTruncated=true).`
    );
  }
  const needle = redactSensitiveText((options.query ?? '').trim()).toLowerCase();
  const filtered = partitioned.findings.filter((item) =>
    matchesSarifFilter(item, options.severity, needle)
  );
  const { page, pageSize } = clampPagination(options.page, options.pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: resolveSarifMode(snapshot.filesScanned.length, warnings.length),
    warnings,
    filesScanned: snapshot.filesScanned,
    severityCounts: snapshot.severityCounts,
    suppressionsCount: snapshot.suppressionsCount,
    qaIgnoreCount: ignoreScan.count + snapshot.sarifQaIgnoreCount,
    qaIgnoreScanTruncated: ignoreScan.truncated,
    page: safePage,
    pageSize,
    totalFindings: filtered.length,
    totalPages,
    findings: filtered.slice(start, start + pageSize),
    baseline: partitioned.summary,
  };
}
