// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Zero-dependency strict JSON token inspector: duplicate-key rejection & Python-compatible canonical JSON.

interface JsonCursor {
  readonly src: string;
  pos: number;
}

type JsonAstNode =
  | { readonly kind: 'raw'; readonly text: string }
  | { readonly kind: 'array'; readonly items: readonly JsonAstNode[] }
  | {
      readonly kind: 'object';
      readonly entries: readonly { readonly key: string; readonly value: JsonAstNode }[];
    };

interface JsonStringToken {
  readonly raw: string;
  readonly decoded: string;
}

type ObjectEntryResult =
  | { readonly ok: true; readonly key: string; readonly value: JsonAstNode }
  | { readonly ok: false; readonly duplicateKey: string; readonly depthExceeded?: boolean };

export type StrictJsonTokenResult =
  | { readonly ok: true; readonly ast: JsonAstNode }
  | { readonly ok: false; readonly duplicateKey: string; readonly depthExceeded?: boolean };

export const MAX_JSON_DEPTH = 128;
const WHITESPACE_CODES = new Set([0x20, 0x09, 0x0a, 0x0d]);
const DELIMITER_CHARS = new Set([',', '}', ']', ' ', '\t', '\r', '\n']);

function skipWs(cursor: JsonCursor): void {
  const len = cursor.src.length;
  while (cursor.pos < len && WHITESPACE_CODES.has(cursor.src.charCodeAt(cursor.pos))) {
    cursor.pos += 1;
  }
}

function advanceStringEnd(cursor: JsonCursor): number {
  const start = cursor.pos;
  cursor.pos += 1;
  while (cursor.pos < cursor.src.length) {
    const ch = cursor.src[cursor.pos];
    if (ch === '\\') {
      cursor.pos += 2;
      continue;
    }
    cursor.pos += 1;
    if (ch === '"') {
      break;
    }
  }
  return start;
}

function readJsonStringToken(cursor: JsonCursor): JsonStringToken {
  const start = advanceStringEnd(cursor);
  const raw = cursor.src.slice(start, cursor.pos);
  return { raw, decoded: JSON.parse(raw) as string };
}

function readPrimitiveToken(cursor: JsonCursor): string {
  const start = cursor.pos;
  while (cursor.pos < cursor.src.length && !DELIMITER_CHARS.has(cursor.src[cursor.pos] ?? '')) {
    cursor.pos += 1;
  }
  return cursor.src.slice(start, cursor.pos);
}

function consumeCharIf(cursor: JsonCursor, expected: string): boolean {
  skipWs(cursor);
  if (cursor.src[cursor.pos] !== expected) {
    return false;
  }
  cursor.pos += 1;
  return true;
}

function parseArrayAst(cursor: JsonCursor, depth: number): StrictJsonTokenResult {
  cursor.pos += 1;
  const items: JsonAstNode[] = [];
  if (consumeCharIf(cursor, ']')) {
    return { ok: true, ast: { kind: 'array', items } };
  }
  while (cursor.pos < cursor.src.length) {
    const itemRes = parseValueAst(cursor, depth + 1);
    if (!itemRes.ok) {
      return itemRes;
    }
    items.push(itemRes.ast);
    if (!consumeCharIf(cursor, ',')) {
      consumeCharIf(cursor, ']');
      break;
    }
  }
  return { ok: true, ast: { kind: 'array', items } };
}

function parseObjectEntry(cursor: JsonCursor, seen: Set<string>, depth: number): ObjectEntryResult {
  skipWs(cursor);
  const { decoded: key } = readJsonStringToken(cursor);
  if (seen.has(key)) {
    return { ok: false, duplicateKey: key };
  }
  seen.add(key);
  consumeCharIf(cursor, ':');
  const valRes = parseValueAst(cursor, depth + 1);
  return valRes.ok ? { ok: true, key, value: valRes.ast } : valRes;
}

function parseObjectAst(cursor: JsonCursor, depth: number): StrictJsonTokenResult {
  cursor.pos += 1;
  const entries: Array<{ readonly key: string; readonly value: JsonAstNode }> = [];
  const seen = new Set<string>();
  if (consumeCharIf(cursor, '}')) {
    return { ok: true, ast: { kind: 'object', entries } };
  }
  while (cursor.pos < cursor.src.length) {
    const entryRes = parseObjectEntry(cursor, seen, depth);
    if (!entryRes.ok) {
      return entryRes;
    }
    entries.push({ key: entryRes.key, value: entryRes.value });
    if (!consumeCharIf(cursor, ',')) {
      consumeCharIf(cursor, '}');
      break;
    }
  }
  return { ok: true, ast: { kind: 'object', entries } };
}

function parseCompositeAst(cursor: JsonCursor, ch: string, depth: number): StrictJsonTokenResult {
  if (depth >= MAX_JSON_DEPTH) {
    return { ok: false, duplicateKey: '', depthExceeded: true };
  }
  return ch === '{' ? parseObjectAst(cursor, depth) : parseArrayAst(cursor, depth);
}

function parseValueAst(cursor: JsonCursor, depth = 0): StrictJsonTokenResult {
  skipWs(cursor);
  const ch = cursor.src[cursor.pos];
  if (ch === '{' || ch === '[') {
    return parseCompositeAst(cursor, ch, depth);
  }
  if (ch === '"') {
    const tok = readJsonStringToken(cursor);
    return { ok: true, ast: { kind: 'raw', text: JSON.stringify(tok.decoded) } };
  }
  return { ok: true, ast: { kind: 'raw', text: readPrimitiveToken(cursor) } };
}

export function inspectValidJsonAst(validJsonText: string): StrictJsonTokenResult {
  return parseValueAst({ src: validJsonText, pos: 0 }, 0);
}

function compareCodePoint(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function serializeCanonicalNode(node: JsonAstNode, excludedTopKeys?: ReadonlySet<string>): string {
  if (node.kind === 'raw') {
    return node.text;
  }
  if (node.kind === 'array') {
    return `[${node.items.map((item) => serializeCanonicalNode(item)).join(',')}]`;
  }
  const filtered = excludedTopKeys
    ? node.entries.filter((entry) => !excludedTopKeys.has(entry.key))
    : node.entries;
  const sorted = [...filtered].sort((a, b) => compareCodePoint(a.key, b.key));
  const parts = sorted.map(
    (entry) => `${JSON.stringify(entry.key)}:${serializeCanonicalNode(entry.value)}`
  );
  return `{${parts.join(',')}}`;
}

export function canonicalizeJsonExcludingKeys(
  validJsonText: string,
  excludedKeys: readonly string[]
): string | null {
  const inspected = inspectValidJsonAst(validJsonText);
  if (!inspected.ok || inspected.ast.kind !== 'object') {
    return null;
  }
  return serializeCanonicalNode(inspected.ast, new Set(excludedKeys));
}
