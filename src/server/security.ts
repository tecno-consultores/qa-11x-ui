// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { inspectValidJsonAst } from './jsonStrict.js';

export const MAX_READ_FILE_BYTES = 10 * 1024 * 1024;
export const REDACTED_SECRET = '[REDACTED_SECRET]';
export const REDACTED_EMAIL = '[REDACTED_EMAIL]';
export const REDACTED_SSN = '[REDACTED_SSN]';

const FORBIDDEN_JSON_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE_RE = /\u001b\[[0-9;]*[A-Za-z]/g;

const INVISIBLE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xe0000, 0xe007f],
  [0xe0100, 0xe01ef],
];

const REDACTION_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /-----BEGIN[\x20A-Z0-9]{0,24}PRIVATE\x20KEY-----[\s\S]{0,8192}?-----END[\x20A-Z0-9]{0,24}PRIVATE\x20KEY-----/g,
    REDACTED_SECRET,
  ],
  [/-----BEGIN[\x20A-Z0-9]{0,24}PRIVATE\x20KEY-----/g, REDACTED_SECRET],
  [/\b(Bearer|Basic)\s+[a-z0-9._~+/=-]{8,512}(?![a-z0-9._~+/=-])/gi, `$1 ${REDACTED_SECRET}`],
  [/\beyJ[A-Za-z0-9_-]{8,512}\.eyJ[A-Za-z0-9_-]{8,1024}\.[A-Za-z0-9_-]{8,512}\b/g, REDACTED_SECRET],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, REDACTED_SECRET],
  [
    /\b(?:(?:ghp|gho|ghu|ghs|ghr|npm)_[A-Za-z0-9]{10,255}|github_pat_\w{10,255}|glpat-[A-Za-z0-9_-]{10,255})\b/g,
    REDACTED_SECRET,
  ],
  [/\bxox[baprs]-[A-Za-z0-9_-]{10,255}\b/g, REDACTED_SECRET],
  [/\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{10,255}\b/g, REDACTED_SECRET],
  [/\b([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi, `$1${REDACTED_SECRET}$3`],
  [
    /(["']?(?:token|api[_-]?key|secret|password|passwd|auth)["']?\s*[:=]\s*")([^"\r\n]{1,512})"/gi,
    `$1${REDACTED_SECRET}"`,
  ],
  [
    /(["']?(?:token|api[_-]?key|secret|password|passwd|auth)["']?\s*[:=]\s*')([^'\r\n]{1,512})'/gi,
    `$1${REDACTED_SECRET}'`,
  ],
  [
    /((?:token|api[_-]?key|secret|password|passwd|auth)\s*[:=]\s*)([^\s,;'"`]+)/gi,
    `$1${REDACTED_SECRET}`,
  ],
  [
    /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}\b/g,
    REDACTED_EMAIL,
  ],
  [/(?<![A-Za-z0-9_/-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, REDACTED_SSN],
];

export class PathContainmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathContainmentError';
  }
}

export type FileReadResult =
  | { readonly ok: true; readonly content: string; readonly bytes: number }
  | {
      readonly ok: false;
      readonly reason: 'missing' | 'too_large' | 'security' | 'read_error';
      readonly message: string;
    };

export type JsonParseResult =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly message: string };

function isInvisibleCodePoint(codePoint: number): boolean {
  return INVISIBLE_RANGES.some(([min, max]) => codePoint >= min && codePoint <= max);
}

function stripInvisibleCharacters(input: string): string {
  const chars: string[] = [];
  for (const ch of input) {
    if (!isInvisibleCodePoint(ch.codePointAt(0) ?? 0)) {
      chars.push(ch);
    }
  }
  return chars.join('');
}

export function redactSensitiveText(raw: string): string {
  let clean = stripInvisibleCharacters(raw.normalize('NFKC')).replace(ANSI_ESCAPE_RE, '');
  for (const [pattern, replacement] of REDACTION_RULES) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

export function isPathContained(rootReal: string, candidateReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function resolveExistingDirectory(rawPath: string): string | null {
  const trimmed = rawPath.normalize('NFKC').trim();
  if (!trimmed || trimmed.includes('\0')) {
    return null;
  }
  const abs = path.resolve(trimmed);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    return null;
  }
  return fs.realpathSync(abs);
}

function collectUniqueValidRoots(candidates: readonly string[]): string[] {
  const roots: string[] = [];
  for (const item of candidates) {
    const resolved = resolveExistingDirectory(item);
    if (resolved && !roots.includes(resolved)) {
      roots.push(resolved);
    }
  }
  return roots;
}

function buildRootCandidates(defaultWorkspace?: string, envRoots?: string): string[] {
  const trimmedEnv = envRoots ? envRoots.trim() : '';
  if (trimmedEnv.length > 0) {
    return trimmedEnv.split(path.delimiter);
  }
  return [defaultWorkspace ?? process.cwd()];
}

export function resolveAllowedRoots(
  defaultWorkspace?: string,
  envRoots = process.env.QA11X_WORKSPACE_ROOTS
): string[] {
  const roots = collectUniqueValidRoots(buildRootCandidates(defaultWorkspace, envRoots));
  if (roots.length === 0) {
    throw new PathContainmentError('No valid workspace root configured for QA11X_WORKSPACE_ROOTS.');
  }
  return roots;
}

function assertValidPathInput(rawPath: string): string {
  const clean = rawPath.normalize('NFKC').trim();
  if (!clean || clean.includes('\0')) {
    throw new PathContainmentError('Empty or null-byte path rejected (SEC-PATH-01).');
  }
  return clean;
}

function assertAllowedDirectory(
  clean: string,
  absCandidate: string,
  allowedRoots: readonly string[]
): string {
  if (!fs.existsSync(absCandidate)) {
    throw new PathContainmentError(`Workspace path does not exist: ${redactSensitiveText(clean)}`);
  }
  const realCandidate = fs.realpathSync(absCandidate);
  const allowed = allowedRoots.some((root) => isPathContained(root, realCandidate));
  if (!allowed || !fs.statSync(realCandidate).isDirectory()) {
    throw new PathContainmentError(
      `Workspace path rejected outside QA11X_WORKSPACE_ROOTS (SEC-PATH-01): ${redactSensitiveText(clean)}`
    );
  }
  return realCandidate;
}

function resolveCandidateAbsPath(clean: string, defaultRoot: string): string {
  return path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(defaultRoot, clean);
}

export function resolveWorkspaceRoot(
  requestedPath: string | undefined,
  allowedRoots: readonly string[]
): string {
  const [defaultRoot] = allowedRoots;
  if (!defaultRoot) {
    throw new PathContainmentError('Allowed workspace roots list is empty (SEC-PATH-01).');
  }
  const trimmed = requestedPath ? requestedPath.trim() : '';
  if (trimmed.length === 0) {
    return defaultRoot;
  }
  const clean = assertValidPathInput(trimmed);
  return assertAllowedDirectory(clean, resolveCandidateAbsPath(clean, defaultRoot), allowedRoots);
}

function isSymlinkNode(targetPath: string): boolean {
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  return stat !== undefined && stat.isSymbolicLink();
}

function assertNoSymlinkChain(rootReal: string, targetPath: string): void {
  const rel = path.relative(rootReal, targetPath);
  if (!rel || rel === '.') {
    return;
  }
  let cursor = rootReal;
  for (const segment of rel.split(path.sep)) {
    cursor = path.join(cursor, segment);
    if (isSymlinkNode(cursor)) {
      throw new PathContainmentError(
        `Symlink segment rejected by SEC-PATH-01: ${path.relative(rootReal, cursor)}`
      );
    }
  }
}

export function resolveContainedFile(workspaceRoot: string, rawTarget: string): string {
  const clean = assertValidPathInput(rawTarget);
  const rootReal = fs.realpathSync(workspaceRoot);
  const candidate = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(rootReal, clean);
  if (!isPathContained(rootReal, candidate)) {
    throw new PathContainmentError(
      `Path escapes workspace root (SEC-PATH-01): ${redactSensitiveText(clean)}`
    );
  }
  assertNoSymlinkChain(rootReal, candidate);
  if (fs.existsSync(candidate)) {
    const finalReal = fs.realpathSync(candidate);
    if (!isPathContained(rootReal, finalReal)) {
      throw new PathContainmentError(
        `Resolved target escapes workspace root (SEC-PATH-01): ${redactSensitiveText(clean)}`
      );
    }
  }
  return candidate;
}

const OPEN_NOFOLLOW_FLAGS = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);

function readDescriptorBounded(fd: number, maxBytes: number): FileReadResult {
  const stat = fs.fstatSync(fd);
  if (!stat.isFile()) {
    return { ok: false, reason: 'security', message: 'Target path is not a regular file.' };
  }
  if (stat.size > maxBytes) {
    return {
      ok: false,
      reason: 'too_large',
      message: `File exceeds read limit (${stat.size} > ${maxBytes} bytes).`,
    };
  }
  const content = fs.readFileSync(fd, 'utf8');
  return { ok: true, content, bytes: stat.size };
}

function extractFsErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code);
  }
  return '';
}

function classifyOpenError(err: unknown): FileReadResult {
  const code = extractFsErrorCode(err);
  if (code === 'ENOENT') {
    return { ok: false, reason: 'missing', message: 'File not found.' };
  }
  if (code === 'ELOOP' || code === 'EISDIR') {
    return {
      ok: false,
      reason: 'security',
      message: 'Symlink or non-file rejected by O_NOFOLLOW (SEC-PATH-01).',
    };
  }
  const msg = err instanceof Error ? err.message : 'Unable to read file.';
  return { ok: false, reason: 'read_error', message: redactSensitiveText(msg) };
}

export function readFileNoFollow(targetPath: string, maxBytes: number): FileReadResult {
  let fd: number;
  try {
    fd = fs.openSync(targetPath, OPEN_NOFOLLOW_FLAGS);
  } catch (err: unknown) {
    return classifyOpenError(err);
  }
  try {
    return readDescriptorBounded(fd, maxBytes);
  } finally {
    fs.closeSync(fd);
  }
}

export function readContainedTextFile(
  workspaceRoot: string,
  rawTarget: string,
  maxBytes = MAX_READ_FILE_BYTES
): FileReadResult {
  try {
    const safePath = resolveContainedFile(workspaceRoot, rawTarget);
    return readFileNoFollow(safePath, maxBytes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Path containment failure.';
    return { ok: false, reason: 'security', message: msg };
  }
}

export function parseJsonSafe(rawText: string): JsonParseResult {
  try {
    const dupCheck = inspectValidJsonAst(rawText);
    if (!dupCheck.ok) {
      if (dupCheck.depthExceeded) {
        return {
          ok: false,
          message: 'JSON nesting depth exceeds maximum allowed limit (128).',
        };
      }
      return {
        ok: false,
        message: `Duplicate JSON key rejected: ${redactSensitiveText(dupCheck.duplicateKey)}`,
      };
    }
    const parsed: unknown = JSON.parse(rawText, (key, value: unknown) =>
      FORBIDDEN_JSON_KEYS.has(key) ? undefined : value
    );
    return { ok: true, value: parsed };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { ok: false, message: redactSensitiveText(msg) };
  }
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readStringField(obj: Record<string, unknown>, key: string, fallback = ''): string {
  const val = obj[key];
  return typeof val === 'string' ? redactSensitiveText(val.trim()) : fallback;
}

export function readNumberField(obj: Record<string, unknown>, key: string, fallback = 0): number {
  const val = obj[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function readStringList(obj: Record<string, unknown>, key: string): string[] {
  const raw = obj[key];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => redactSensitiveText(item.trim()));
}
