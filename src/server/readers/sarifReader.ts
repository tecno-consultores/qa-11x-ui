// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  DEFAULT_SARIF_PAGE_SIZE,
  MAX_SARIF_CODE_FLOWS,
  MAX_SARIF_PAGE_SIZE,
  MAX_SARIF_THREAD_FLOW_STEPS,
  type SarifCodeFlow,
  type SarifCodeFlowStep,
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
const FORBIDDEN_SARIF_KEYS = new Set(['snippet', 'contextRegion', 'contents', 'rendered']);
const HEX64_LOWER_RE = /^[0-9a-f]{64}$/;
const URI_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const LEADING_DOT_SLASH_RE = /^(?:\.\/)+/;
const INVALID_SARIF_DOC_MSG = 'Invalid SARIF 2.1.0 document.';
const UNKNOWN_ARTIFACT_FILE = 'unknown';
const DIGITS_ONLY_RE = /^\d+$/;
const DECIMAL_WITH_DOT_RE = /^\d+\.\d*$/;
const LEADING_DOT_DEC_RE = /^\.\d+$/;
const EXPONENT_RE = /^[+-]?\d+$/;

interface ParsedRuleMeta {
  readonly id: string;
  readonly meta: RuleSeverityMeta;
}

interface ArtifactUriCheck {
  readonly file: string;
  readonly rejectedReason?: string;
}

interface ResultLocation {
  readonly file: string;
  readonly line: number;
  readonly rejectedReason?: string;
}

interface FingerprintExtraction {
  readonly fingerprint: string | undefined;
  readonly invalid: boolean;
}

interface SarifDiscoveryResult {
  readonly filesScanned: readonly string[];
  readonly warnings: readonly string[];
}

interface SarifFileContext {
  readonly workspaceRoot: string;
  readonly relFile: string;
  readonly acc: ParsedRunAccumulator;
  readonly warnings: string[];
  invalidFingerprints: number;
}

interface SarifRunContext {
  readonly fileCtx: SarifFileContext;
  readonly engine: string;
  readonly ruleMap: ReadonlyMap<string, RuleSeverityMeta>;
}

interface SuppressionState {
  readonly suppressed: boolean;
  readonly hasQaIgnore: boolean;
}

interface IgnoreScanResult {
  readonly count: number;
  readonly truncated: boolean;
}

type ParsedSarifRuns =
  | { readonly ok: true; readonly runs: readonly unknown[] }
  | { readonly ok: false; readonly error: string };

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

function decodeUriCandidate(rawUri: string): string | null {
  try {
    return decodeURIComponent(rawUri);
  } catch {
    return null;
  }
}

function hasForbiddenUriPrefix(rawUri: string): boolean {
  return rawUri.includes('\0') || URI_SCHEME_RE.test(rawUri);
}

function hasUnsafeUriSyntax(rawUri: string): string | null {
  if (hasForbiddenUriPrefix(rawUri)) {
    return 'URI scheme, drive prefix, or null byte forbidden';
  }
  return rawUri.replaceAll('\\', '/').startsWith('/') ? 'absolute path forbidden' : null;
}

function hasTraversalSegment(normalized: string): boolean {
  return normalized.split('/').some((seg) => seg === '..');
}

function verifyArtifactContainment(workspaceRoot: string, normalized: string): ArtifactUriCheck {
  try {
    resolveContainedFile(workspaceRoot, normalized);
  } catch {
    return { file: UNKNOWN_ARTIFACT_FILE, rejectedReason: 'symlink or workspace escape' };
  }
  const clean = normalized.replace(LEADING_DOT_SLASH_RE, '');
  return { file: clean || UNKNOWN_ARTIFACT_FILE };
}

function validateContainedArtifactUri(workspaceRoot: string, decodedUri: string): ArtifactUriCheck {
  const syntaxErr = hasUnsafeUriSyntax(decodedUri);
  if (syntaxErr) {
    return { file: UNKNOWN_ARTIFACT_FILE, rejectedReason: syntaxErr };
  }
  const normalized = decodedUri.replaceAll('\\', '/');
  if (hasTraversalSegment(normalized)) {
    return { file: UNKNOWN_ARTIFACT_FILE, rejectedReason: 'path traversal segment forbidden' };
  }
  return verifyArtifactContainment(workspaceRoot, normalized);
}

function normalizeSafeArtifactUri(workspaceRoot: string, rawUri: string): ArtifactUriCheck {
  const trimmed = rawUri.trim();
  if (!trimmed) {
    return { file: UNKNOWN_ARTIFACT_FILE };
  }
  const decoded = decodeUriCandidate(trimmed);
  if (decoded === null) {
    return { file: UNKNOWN_ARTIFACT_FILE, rejectedReason: 'malformed percent-encoding' };
  }
  return validateContainedArtifactUri(workspaceRoot, decoded);
}

function readRawArtifactUri(phys: Record<string, unknown> | null): string {
  const art = phys ? asObj(phys.artifactLocation) : null;
  return art && typeof art.uri === 'string' ? art.uri : '';
}

function extractResultLocation(
  item: Record<string, unknown>,
  workspaceRoot: string
): ResultLocation {
  const phys = readPhysicalLocation(item);
  const reg = phys ? asObj(phys.region) : null;
  const safeUri = normalizeSafeArtifactUri(workspaceRoot, readRawArtifactUri(phys));
  return {
    file: redactSensitiveText(safeUri.file),
    line: readRegionStartLine(reg),
    ...(safeUri.rejectedReason ? { rejectedReason: safeUri.rejectedReason } : {}),
  };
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

function validatePrimaryLineHash(rawVal: unknown): FingerprintExtraction {
  if (typeof rawVal !== 'string') {
    return { fingerprint: undefined, invalid: true };
  }
  const trimmed = rawVal.trim();
  return HEX64_LOWER_RE.test(trimmed)
    ? { fingerprint: trimmed, invalid: false }
    : { fingerprint: undefined, invalid: true };
}

function extractResultFingerprint(item: Record<string, unknown>): FingerprintExtraction {
  const partials = asObj(item.partialFingerprints);
  if (!partials || !Object.prototype.hasOwnProperty.call(partials, 'primaryLocationLineHash')) {
    return { fingerprint: undefined, invalid: false };
  }
  return validatePrimaryLineHash(partials.primaryLocationLineHash);
}

function recordFindingCounters(
  acc: ParsedRunAccumulator,
  severity: SarifSeverity,
  sup: SuppressionState
): void {
  if (sup.suppressed) {
    acc.suppressionsCount += 1;
  } else {
    acc.severityCounts[severity] += 1;
  }
  acc.sarifQaIgnoreCount += sup.hasQaIgnore ? 1 : 0;
}

function readOptionalFlowMessage(record: Record<string, unknown>): string | undefined {
  const msgObj = asObj(record.message);
  const text = msgObj ? readStringField(msgObj, 'text', '') : '';
  return text || undefined;
}

function buildSafeFlowStep(
  loc: Record<string, unknown>,
  phys: Record<string, unknown>,
  fileCtx: SarifFileContext
): SarifCodeFlowStep | null {
  const safeUri = normalizeSafeArtifactUri(fileCtx.workspaceRoot, readRawArtifactUri(phys));
  if (safeUri.rejectedReason) {
    fileCtx.warnings.push(
      `${fileCtx.relFile}: SEC-PATH-01 rejected unsafe codeFlow URI (${safeUri.rejectedReason}).`
    );
    return null;
  }
  const message = readOptionalFlowMessage(loc);
  const step: SarifCodeFlowStep = {
    file: redactSensitiveText(safeUri.file),
    line: readRegionStartLine(asObj(phys.region)),
  };
  return message ? { ...step, message } : step;
}

function readFlowStepLocation(rawTfl: unknown): Record<string, unknown> | null {
  const tfl = asObj(rawTfl);
  return tfl ? asObj(tfl.location) : null;
}

function parseFlowStep(rawTfl: unknown, fileCtx: SarifFileContext): SarifCodeFlowStep | null {
  const loc = readFlowStepLocation(rawTfl);
  const phys = loc ? asObj(loc.physicalLocation) : null;
  if (!loc || !phys) {
    return null;
  }
  return readRawArtifactUri(phys).trim() ? buildSafeFlowStep(loc, phys, fileCtx) : null;
}

function parseThreadFlowSteps(
  rawThreadFlow: unknown,
  fileCtx: SarifFileContext
): SarifCodeFlowStep[] {
  const tf = asObj(rawThreadFlow);
  const locs = tf && Array.isArray(tf.locations) ? tf.locations : [];
  return locs
    .map((rawLoc) => parseFlowStep(rawLoc, fileCtx))
    .filter((step): step is SarifCodeFlowStep => step !== null)
    .slice(0, MAX_SARIF_THREAD_FLOW_STEPS);
}

function parseSingleCodeFlow(rawFlow: unknown, fileCtx: SarifFileContext): SarifCodeFlow | null {
  const cf = asObj(rawFlow);
  if (!cf || !Array.isArray(cf.threadFlows)) {
    return null;
  }
  const steps = cf.threadFlows
    .flatMap((tf) => parseThreadFlowSteps(tf, fileCtx))
    .slice(0, MAX_SARIF_THREAD_FLOW_STEPS);
  if (steps.length === 0) {
    return null;
  }
  const message = readOptionalFlowMessage(cf);
  return message ? { message, steps } : { steps };
}

function extractResultCodeFlows(
  item: Record<string, unknown>,
  fileCtx: SarifFileContext
): readonly SarifCodeFlow[] | undefined {
  if (!Array.isArray(item.codeFlows)) {
    return undefined;
  }
  const flows = item.codeFlows
    .map((rawFlow) => parseSingleCodeFlow(rawFlow, fileCtx))
    .filter((flow): flow is SarifCodeFlow => flow !== null)
    .slice(0, MAX_SARIF_CODE_FLOWS);
  return flows.length > 0 ? flows : undefined;
}

function appendValidatedFinding(
  item: Record<string, unknown>,
  location: ResultLocation,
  runCtx: SarifRunContext
): void {
  const ruleId = readStringField(item, 'ruleId', 'unknown-rule');
  const severity = resolveResultSeverity(item, runCtx.ruleMap.get(ruleId));
  const sup = inspectSuppressionState(item.suppressions);
  const fpRes = extractResultFingerprint(item);
  if (fpRes.invalid) {
    runCtx.fileCtx.invalidFingerprints += 1;
  }
  const codeFlows = extractResultCodeFlows(item, runCtx.fileCtx);
  recordFindingCounters(runCtx.fileCtx.acc, severity, sup);
  runCtx.fileCtx.acc.findings.push({
    ruleId,
    severity,
    engine: runCtx.engine,
    file: location.file,
    line: location.line,
    message: extractResultMessage(item, ruleId),
    suppressed: sup.suppressed,
    ...(fpRes.fingerprint ? { fingerprint: fpRes.fingerprint } : {}),
    ...(codeFlows ? { codeFlows } : {}),
  });
}

function recordSarifResult(rawItem: unknown, runCtx: SarifRunContext): void {
  const item = asObj(rawItem);
  if (!item) {
    return;
  }
  const location = extractResultLocation(item, runCtx.fileCtx.workspaceRoot);
  if (location.rejectedReason) {
    runCtx.fileCtx.warnings.push(
      `${runCtx.fileCtx.relFile}: SEC-PATH-01 rejected unsafe artifact URI (${location.rejectedReason}).`
    );
    return;
  }
  appendValidatedFinding(item, location, runCtx);
}

function ingestSarifRun(
  runObj: Record<string, unknown>,
  fallbackEngine: string,
  fileCtx: SarifFileContext
): void {
  const runCtx: SarifRunContext = {
    fileCtx,
    engine: resolveEngineName(runObj, fallbackEngine),
    ruleMap: buildRuleMetaMap(runObj),
  };
  const results = Array.isArray(runObj.results) ? runObj.results : [];
  for (const rawItem of results) {
    recordSarifResult(rawItem, runCtx);
  }
}

function isExistingDirectory(dirAbs: string): boolean {
  return fs.existsSync(dirAbs) && fs.statSync(dirAbs).isDirectory();
}

function classifySarifDirEntry(
  entry: fs.Dirent,
  relDir: string,
  warnings: string[]
): string | null {
  if (entry.isSymbolicLink()) {
    warnings.push(`${relDir}/${entry.name}: Symlink rejected by SEC-PATH-01.`);
    return null;
  }
  return entry.isFile() ? `${relDir}/${entry.name}` : null;
}

function collectDirSarifEntries(dirAbs: string, relDir: string, warnings: string[]): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (!entry.name.endsWith('.sarif')) {
      continue;
    }
    const accepted = classifySarifDirEntry(entry, relDir, warnings);
    if (accepted) {
      files.push(accepted);
    }
  }
  return files;
}

function listSarifFilesInDir(workspaceRoot: string, relDir: string, warnings: string[]): string[] {
  let dirAbs: string;
  try {
    dirAbs = resolveContainedFile(workspaceRoot, relDir);
  } catch {
    warnings.push(`${relDir}: Directory rejected by SEC-PATH-01.`);
    return [];
  }
  if (!isExistingDirectory(dirAbs)) {
    return [];
  }
  return collectDirSarifEntries(dirAbs, relDir, warnings);
}

function listSarifFiles(workspaceRoot: string): SarifDiscoveryResult {
  const warnings: string[] = [];
  const files = SARIF_DIRS.flatMap((relDir) =>
    listSarifFilesInDir(workspaceRoot, relDir, warnings)
  );
  files.sort((a, b) => a.localeCompare(b));
  warnings.sort((a, b) => a.localeCompare(b));
  return { filesScanned: files, warnings };
}

function countMarkerLinesInFile(workspaceRoot: string, absPath: string): number {
  const relPath = path.relative(workspaceRoot, absPath);
  const res = readContainedTextFile(workspaceRoot, relPath, MAX_SOURCE_SCAN_BYTES);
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
  const count = state.files.reduce(
    (sum, file) => sum + countMarkerLinesInFile(workspaceRoot, file),
    0
  );
  return { count, truncated: state.truncated };
}

function findForbiddenKeyInArray(items: readonly unknown[]): string | null {
  for (const item of items) {
    const found = findForbiddenSarifKey(item);
    if (found) {
      return found;
    }
  }
  return null;
}

function findForbiddenKeyInRecord(record: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(record)) {
    if (FORBIDDEN_SARIF_KEYS.has(key)) {
      return key;
    }
    const nested = findForbiddenSarifKey(value);
    if (nested) {
      return nested;
    }
  }
  return null;
}

function findForbiddenSarifKey(node: unknown): string | null {
  if (Array.isArray(node)) {
    return findForbiddenKeyInArray(node);
  }
  return isPlainRecord(node) ? findForbiddenKeyInRecord(node) : null;
}

function isValidSarifRoot(value: unknown): value is { readonly runs: unknown[] } {
  return isPlainRecord(value) && Array.isArray(value.runs);
}

function parseSarifRuns(rawContent: string): ParsedSarifRuns {
  const parsed = parseJsonSafe(rawContent);
  if (!parsed.ok) {
    return { ok: false, error: parsed.message };
  }
  if (!isValidSarifRoot(parsed.value)) {
    return { ok: false, error: INVALID_SARIF_DOC_MSG };
  }
  const forbiddenKey = findForbiddenSarifKey(parsed.value);
  if (forbiddenKey) {
    return {
      ok: false,
      error: `I4/SEC-06 policy violation: forbidden embedded source field '${forbiddenKey}' rejected.`,
    };
  }
  return { ok: true, runs: parsed.value.runs };
}

function ingestParsedSarifRuns(
  runs: readonly unknown[],
  fallbackEngine: string,
  fileCtx: SarifFileContext
): void {
  for (const run of runs) {
    const runObj = asObj(run);
    if (runObj) {
      ingestSarifRun(runObj, fallbackEngine, fileCtx);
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
  const parsed = parseSarifRuns(res.content);
  if (!parsed.ok) {
    warnings.push(`${relFile}: ${parsed.error}`);
    return;
  }
  const fileCtx: SarifFileContext = {
    workspaceRoot,
    relFile,
    acc,
    warnings,
    invalidFingerprints: 0,
  };
  ingestParsedSarifRuns(parsed.runs, path.basename(relFile, '.sarif'), fileCtx);
  if (fileCtx.invalidFingerprints > 0) {
    warnings.push(
      `${relFile}: Ignored ${fileCtx.invalidFingerprints} invalid primaryLocationLineHash fingerprint(s) (expected 64-hex lowercase).`
    );
  }
}

function loadCachedSarifSnapshot(workspaceRoot: string): CachedSarifSnapshot {
  const discovery = listSarifFiles(workspaceRoot);
  const fileSig = computeFilesSignature(workspaceRoot, discovery.filesScanned);
  const sig = `${fileSig}|${discovery.warnings.join('|')}`;
  const hit = sarifSnapshotCache.get(workspaceRoot, sig);
  if (hit) {
    return hit;
  }
  const warnings = [...discovery.warnings];
  const acc: ParsedRunAccumulator = {
    findings: [],
    severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 },
    suppressionsCount: 0,
    sarifQaIgnoreCount: 0,
  };
  for (const relFile of discovery.filesScanned) {
    ingestSarifFile(workspaceRoot, relFile, acc, warnings);
  }
  const snapshot: CachedSarifSnapshot = {
    filesScanned: discovery.filesScanned,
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
  const warnings = [...snapshot.warnings, ...baseline.warnings, ...partitioned.warnings];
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
