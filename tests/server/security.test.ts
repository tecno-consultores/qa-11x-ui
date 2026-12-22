// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalizeJsonExcludingKeys, inspectValidJsonAst } from '../../src/server/jsonStrict.js';
import { BoundedFileCache, statSignatureForFile } from '../../src/server/readers/readerCache.js';
import {
  PathContainmentError,
  isPathContained,
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readFileNoFollow,
  readStringField,
  redactSensitiveText,
  resolveAllowedRoots,
  resolveContainedFile,
  resolveWorkspaceRoot,
} from '../../src/server/security.js';
import { createTempWorkspaces, type TempWorkspaceHandle } from '../helpers/trimodalFixtures.js';

let handle: TempWorkspaceHandle | null = null;

afterEach(() => {
  handle?.cleanup();
  handle = null;
});

describe('security.ts & jsonStrict.ts — REQ-001 SEC-PATH-01 O_NOFOLLOW, duplicate-key rejection & SEC-06', () => {
  it('REQ-001: redacts secrets, credentials, PII, ANSI escapes, and invisible bidi smuggling', () => {
    const raw = [
      '\u001b[31mERROR\u001b[0m',
      '\u202eBearer secret_token_value_123456',
      'https://admin:hunter2@db.internal/app',
      'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234',
      'sk-proj-1234567890abcdefghijklmnop',
      'AKIAIOSFODNN7EXAMPLE',
      'api_key=my_secret_key_val',
      'dev@example.com',
      '123-45-6789',
      '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQE\n-----END RSA PRIVATE KEY-----',
    ].join(' ');

    const clean = redactSensitiveText(raw);
    expect(clean).not.toContain('secret_token_value_123456');
    expect(clean).not.toContain('hunter2');
    expect(clean).not.toContain('ghp_');
    expect(clean).not.toContain('sk-proj-');
    expect(clean).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(clean).not.toContain('my_secret_key_val');
    expect(clean).not.toContain('dev@example.com');
    expect(clean).not.toContain('123-45-6789');
    expect(clean).not.toContain('MIIEowIBAAKCAQE');
    expect(clean).not.toContain('\u001b');
    expect(clean).not.toContain('\u202e');
    expect(clean).toContain('[REDACTED_SECRET]');
    expect(clean).toContain('[REDACTED_EMAIL]');
    expect(clean).toContain('[REDACTED_SSN]');
  });

  it('REQ-001: enforces QA11X_WORKSPACE_ROOTS, O_NOFOLLOW ELOOP descriptor reads, and size bounds', () => {
    const current = createTempWorkspaces();
    handle = current;
    const roots = resolveAllowedRoots(
      current.dir,
      ` ${path.delimiter}${current.dir}${path.delimiter}${current.dir}${path.delimiter}/nonexistent-dir`
    );
    expect(roots).toHaveLength(1);
    expect(resolveWorkspaceRoot(undefined, roots)).toBe(roots[0]);
    const subDirRel = path.join(current.dir, 'child-ws');
    fs.mkdirSync(subDirRel);
    expect(resolveWorkspaceRoot('child-ws', roots)).toBe(fs.realpathSync(subDirRel));
    expect(resolveWorkspaceRoot(subDirRel, roots)).toBe(fs.realpathSync(subDirRel));
    const firstRoot = roots[0] ?? '';
    expect(isPathContained(firstRoot, path.join(firstRoot, 'sub'))).toBe(true);
    expect(resolveAllowedRoots(undefined, '')).toHaveLength(1);
    const wsDir = current.dir;
    expect(resolveContainedFile(wsDir, '.')).toBe(fs.realpathSync(wsDir));
    expect(resolveContainedFile(wsDir, path.join(wsDir, 'a.txt'))).toContain('a.txt');
    expect(() => resolveContainedFile(wsDir, '')).toThrow(PathContainmentError);

    expect(() => resolveAllowedRoots('/nonexistent/qa11x/path', '')).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot(undefined, [])).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot(current.outsideDir, roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('../outside', roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('bad\0path', roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('missing-subdir', roots)).toThrow(PathContainmentError);

    const outsideFile = path.join(current.outsideDir, 'escape.txt');
    fs.writeFileSync(outsideFile, 'secret', 'utf8');
    const symPath = path.join(current.dir, 'link.txt');
    fs.symlinkSync(outsideFile, symPath);

    expect(() => resolveContainedFile(current.dir, '../outside/escape.txt')).toThrow(
      PathContainmentError
    );
    expect(() => resolveContainedFile(current.dir, 'link.txt')).toThrow(PathContainmentError);

    // Direct O_NOFOLLOW descriptor read against a symlink rejects with ELOOP -> security
    const directNoFollow = readFileNoFollow(symPath, 1024);
    expect(directNoFollow.ok).toBe(false);
    if (!directNoFollow.ok) {
      expect(directNoFollow.reason).toBe('security');
      expect(directNoFollow.message).toContain('O_NOFOLLOW');
    }

    const symRead = readContainedTextFile(current.dir, 'link.txt');
    expect(symRead.ok).toBe(false);
    if (!symRead.ok) {
      expect(symRead.reason).toBe('security');
    }

    const subDir = path.join(current.dir, 'folder');
    fs.mkdirSync(subDir);
    const dirRead = readContainedTextFile(current.dir, 'folder');
    expect(dirRead.ok).toBe(false);
    if (!dirRead.ok) {
      expect(dirRead.reason).toBe('security');
    }

    const bigFile = path.join(current.dir, 'big.txt');
    fs.writeFileSync(bigFile, 'x'.repeat(200), 'utf8');
    const bigRead = readContainedTextFile(current.dir, 'big.txt', 100);
    expect(bigRead.ok).toBe(false);
    if (!bigRead.ok) {
      expect(bigRead.reason).toBe('too_large');
    }

    const missingRead = readContainedTextFile(current.dir, 'does-not-exist.json');
    expect(missingRead.ok).toBe(false);
    if (!missingRead.ok) {
      expect(missingRead.reason).toBe('missing');
    }

    // statSignatureForFile covers missing, symlink, and regular file
    expect(statSignatureForFile(path.join(current.dir, 'missing.txt'))).toBe('missing');
    expect(statSignatureForFile(symPath)).toBe('symlink');
    expect(statSignatureForFile(bigFile)).toContain(':200');
  });

  it('REQ-001: strips prototype-pollution keys, rejects duplicate JSON keys, and canonicalizes preserving float tokens', () => {
    const safe = parseJsonSafe('{"ok":true,"__proto__":{"polluted":1},"constructor":{"x":2}}');
    expect(safe.ok).toBe(true);
    if (safe.ok) {
      const obj = safe.value as Record<string, unknown>;
      expect(obj.ok).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(obj, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(obj, 'constructor')).toBe(false);
    }

    const broken = parseJsonSafe('{ invalid');
    expect(broken.ok).toBe(false);

    const dupRoot = parseJsonSafe('{"tier":"enterprise","tier":"starter"}');
    expect(dupRoot.ok).toBe(false);
    if (!dupRoot.ok) {
      expect(dupRoot.message).toContain('Duplicate JSON key');
    }

    const dupNested = parseJsonSafe('{"items":[{"a":1,"\\u0061":2}]}');
    expect(dupNested.ok).toBe(false);

    const dupEmpty = parseJsonSafe(
      '{"emptyObj":{},"emptyArr":[],"escaped":"a\\"b\\\\c","num":96.0,"nil":null}'
    );
    expect(dupEmpty.ok).toBe(true);

    // Canonicalizer preserves exact raw numeric tokens (96.0) and sorts keys by Unicode code point
    const canon = canonicalizeJsonExcludingKeys(
      '{"z":96.0,"a":[1,{"d":true,"c":false}],"attestation_sha256":"ignored","b":"ok"}',
      ['attestation_sha256']
    );
    expect(canon).toBe('{"a":[1,{"c":false,"d":true}],"b":"ok","z":96.0}');
    expect(canonicalizeJsonExcludingKeys('[1,2,3]', [])).toBeNull();
    expect(canonicalizeJsonExcludingKeys('{"a":1,"a":2}', [])).toBeNull();
    expect(inspectValidJsonAst('{"k":1}').ok).toBe(true);
  });

  it('REQ-003: BoundedFileCache handles hits, signature invalidation, eviction at 64 entries, and clear', () => {
    const cache = new BoundedFileCache<number>();
    for (let i = 0; i < 66; i += 1) {
      cache.set(`key-${i}`, `sig-${i}`, i);
    }
    expect(cache.get('key-0', 'sig-0')).toBeUndefined();
    expect(cache.get('key-65', 'sig-65')).toBe(65);
    expect(cache.get('key-65', 'changed-sig')).toBeUndefined();
    cache.set('key-65', 'changed-sig', 99);
    expect(cache.get('key-65', 'changed-sig')).toBe(99);
    cache.clear();
    expect(cache.get('key-65', 'changed-sig')).toBeUndefined();
  });

  it('CON-12: redacts JSON-quoted secrets, rejects deep JSON >128 levels, and tests readStringField/isPlainRecord', () => {
    const jsonSecret =
      '{"password":"my-json-secret-value","api_key":"secret-k-123","auth":\'single-secret\'}';
    const redacted = redactSensitiveText(jsonSecret);
    expect(redacted).not.toContain('my-json-secret-value');
    expect(redacted).not.toContain('secret-k-123');
    expect(redacted).not.toContain('single-secret');
    expect(redacted).toContain('[REDACTED_SECRET]');

    const deepJson = `${'['.repeat(140)}1${']'.repeat(140)}`;
    const deepRes = parseJsonSafe(deepJson);
    expect(deepRes.ok).toBe(false);
    if (!deepRes.ok) {
      expect(deepRes.message).toContain('128');
    }

    const deepObj = `${'{"a":'.repeat(140)}1${'}'.repeat(140)}`;
    expect(parseJsonSafe(deepObj).ok).toBe(false);

    expect(isPlainRecord({ a: 1 })).toBe(true);
    expect(isPlainRecord(null)).toBe(false);
    expect(isPlainRecord([1])).toBe(false);
    expect(readStringField({ msg: '  Bearer abcdef1234567890  ' }, 'msg')).toContain(
      '[REDACTED_SECRET]'
    );
    expect(readStringField({ msg: 42 }, 'msg', 'fallback')).toBe('fallback');
  });
});
