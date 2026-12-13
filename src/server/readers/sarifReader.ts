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
  readStringField,
  redactSensitiveText,
  resolveContainedFile,
} from '../security.js';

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
const MAX_SOURCE_SCAN_FILES = 400;
const MAX_SOURCE_SCAN_BYTES = 512 * 1024;
const QA_IGNORE_MARKER = 'qa-11x-ignore';

export interface SarifQueryOptions {
  readonly severity?: SarifSeverity;
  readonly query?: string;
  readonly page?: number;
  readonly pageSize?: number;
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

const VALID_SEV_MAP: Readonly<Record<string, SarifSeverity | undefined>> = {
  CRITICAL: 'CRITICAL',
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
};

function asObj(value: unknown): Record<string, unknown> | null {
  return isPlainRecord(value) ? value : null;
}

function parseExplicitSeverity(raw: unknown): SarifSeverity | undefined {
  return typeof raw === 'string' ? VALID_SEV_MAP[raw.trim().toUpperCase()] : undefined;
}

function parseFiniteNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : undefined;
  }
  if (typeof raw !== 'string') {
    return undefined;
  }
  const num = Number.parseFloat(raw.trim());
  return Number.isFinite(num) ? num : undefined;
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

function parseSingleRuleMeta(
  rule: unknown
): { readonly id: string; readonly meta: RuleSeverityMeta } | null {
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

function resolveItemCvss(
  props: Record<string, unknown> | null,
  meta: RuleSeverityMeta | undefined
): number | undefined {
  const fromItem = props ? parseFiniteNumber(props['security-severity']) : undefined;
  return fromItem ?? (meta ? meta.cvss : undefined);
}

function resolveItemExplicitSeverity(
  props: Record<string, unknown> | null,
  meta: RuleSeverityMeta | undefined
): SarifSeverity | undefined {
  const fromItem = props ? parseExplicitSeverity(props.severity) : undefined;
  return fromItem ?? (meta ? meta.explicitSeverity : undefined);
}

function resolveResultSeverity(
  item: Record<string, unknown>,
  meta: RuleSeverityMeta | undefined
): SarifSeverity {
  const props = asObj(item.properties);
  const cvss = resolveItemCvss(props, meta);
  if (cvss !== undefined) {
    return mapCvssToSeverity(cvss);
  }
  const explicit = resolveItemExplicitSeverity(props, meta);
  if (explicit) {
    return explicit;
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

function extractResultLocation(item: Record<string, unknown>): {
  readonly file: string;
  readonly line: number;
} {
  const phys = readPhysicalLocation(item);
  const art = phys ? asObj(phys.artifactLocation) : null;
  const reg = phys ? asObj(phys.region) : null;
  const uri = art ? readStringField(art, 'uri', 'unknown') : 'unknown';
  return { file: uri.replace(/^file:\/\//, ''), line: readRegionStartLine(reg) };
}

function isAcceptedSuppression(entry: Record<string, unknown>): boolean {
  return readStringField(entry, 'status', 'accepted').toLowerCase() !== 'rejected';
}

function hasQaIgnoreJustification(entry: Record<string, unknown>): boolean {
  return readStringField(entry, 'justification', '').toLowerCase().includes(QA_IGNORE_MARKER);
}

function inspectSuppressionState(rawSuppressions: unknown): {
  readonly suppressed: boolean;
  readonly hasQaIgnore: boolean;
} {
  const list = Array.isArray(rawSuppressions) ? rawSuppressions : [];
  const records = list.map(asObj).filter((item): item is Record<string, unknown> => item !== null);
  return {
    suppressed: records.some(isAcceptedSuppression),
    hasQaIgnore: records.some(hasQaIgnoreJustification),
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
  const stat = fs.lstatSync(absPath, { throwIfNoEntry: false });
  if (!stat || !stat.isFile() || stat.size > MAX_SOURCE_SCAN_BYTES) {
    return 0;
  }
  const text = fs.readFileSync(absPath, 'utf8');
  if (!text.toLowerCase().includes(QA_IGNORE_MARKER)) {
    return 0;
  }
  return text.split(/\r?\n/).filter((line) => line.toLowerCase().includes(QA_IGNORE_MARKER)).length;
}

function isCollectibleSourceFile(entry: fs.Dirent): boolean {
  return entry.isFile() && SOURCE_SCAN_EXTS.has(path.extname(entry.name));
}

function processScanEntry(
  dirAbs: string,
  entry: fs.Dirent,
  collected: string[],
  depth: number
): void {
  if (entry.isSymbolicLink()) {
    return;
  }
  const full = path.join(dirAbs, entry.name);
  if (entry.isDirectory() && !IGNORED_SCAN_DIRS.has(entry.name)) {
    collectSourceFilesForIgnoreScan(full, collected, depth + 1);
    return;
  }
  if (isCollectibleSourceFile(entry)) {
    collected.push(full);
  }
}

function collectSourceFilesForIgnoreScan(dirAbs: string, collected: string[], depth: number): void {
  if (depth > 6 || collected.length >= MAX_SOURCE_SCAN_FILES) {
    return;
  }
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (collected.length >= MAX_SOURCE_SCAN_FILES) {
      break;
    }
    processScanEntry(dirAbs, entry, collected, depth);
  }
}

function countWorkspaceQaIgnores(workspaceRoot: string): number {
  const files: string[] = [];
  try {
    collectSourceFilesForIgnoreScan(workspaceRoot, files, 0);
  } catch {
    return 0;
  }
  return files.reduce((sum, file) => sum + countMarkerLinesInFile(file), 0);
}

function parseSarifRuns(rawContent: string): unknown[] | null {
  const parsed = parseJsonSafe(rawContent);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return null;
  }
  return Array.isArray(parsed.value.runs) ? parsed.value.runs : null;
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
  const runs = parseSarifRuns(res.content);
  if (!runs) {
    warnings.push(`${relFile}: Invalid SARIF 2.1.0 document.`);
    return;
  }
  const fallbackEngine = path.basename(relFile, '.sarif');
  for (const run of runs) {
    const runObj = asObj(run);
    if (runObj) {
      ingestSarifRun(runObj, fallbackEngine, acc);
    }
  }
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

function clampPagination(
  page?: number,
  pageSize?: number
): {
  readonly page: number;
  readonly pageSize: number;
} {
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

export function loadSarifSummary(
  workspaceRoot: string,
  options: SarifQueryOptions = {}
): SarifSummaryPayload {
  const warnings: string[] = [];
  const filesScanned = listSarifFiles(workspaceRoot);
  const acc: ParsedRunAccumulator = {
    findings: [],
    severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
    suppressionsCount: 0,
    sarifQaIgnoreCount: 0,
  };
  for (const relFile of filesScanned) {
    ingestSarifFile(workspaceRoot, relFile, acc, warnings);
  }
  const needle = redactSensitiveText((options.query ?? '').trim()).toLowerCase();
  const filtered = acc.findings.filter((item) =>
    matchesSarifFilter(item, options.severity, needle)
  );
  const { page, pageSize } = clampPagination(options.page, options.pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: resolveSarifMode(filesScanned.length, warnings.length),
    warnings,
    filesScanned,
    severityCounts: acc.severityCounts,
    suppressionsCount: acc.suppressionsCount,
    qaIgnoreCount: countWorkspaceQaIgnores(workspaceRoot) + acc.sarifQaIgnoreCount,
    page: safePage,
    pageSize,
    totalFindings: filtered.length,
    totalPages,
    findings: filtered.slice(start, start + pageSize),
  };
}
