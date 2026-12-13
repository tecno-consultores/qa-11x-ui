// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PathContainmentError,
  isPathContained,
  parseJsonSafe,
  readContainedTextFile,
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

describe('security.ts — SEC-PATH-01 containment and SEC-06 redaction', () => {
  it('redacts secrets, credentials, PII, ANSI escapes, and invisible bidi smuggling', () => {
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

  it('enforces QA11X_WORKSPACE_ROOTS and blocks traversal, symlinks, and null bytes', () => {
    handle = createTempWorkspaces();
    const roots = resolveAllowedRoots(
      handle.dir,
      ` ${path.delimiter}${handle.dir}${path.delimiter}${handle.dir}${path.delimiter}/nonexistent-dir`
    );
    expect(roots).toHaveLength(1);
    expect(resolveWorkspaceRoot(undefined, roots)).toBe(roots[0]);
    const subDirRel = path.join(handle.dir, 'child-ws');
    fs.mkdirSync(subDirRel);
    expect(resolveWorkspaceRoot('child-ws', roots)).toBe(fs.realpathSync(subDirRel));
    expect(resolveWorkspaceRoot(subDirRel, roots)).toBe(fs.realpathSync(subDirRel));
    const firstRoot = roots[0] ?? '';
    expect(isPathContained(firstRoot, path.join(firstRoot, 'sub'))).toBe(true);
    expect(resolveAllowedRoots(undefined, '')).toHaveLength(1);
    const wsDir = handle.dir;
    expect(resolveContainedFile(wsDir, '.')).toBe(fs.realpathSync(wsDir));
    expect(resolveContainedFile(wsDir, path.join(wsDir, 'a.txt'))).toContain('a.txt');
    expect(() => resolveContainedFile(wsDir, '')).toThrow(PathContainmentError);

    expect(() => resolveAllowedRoots('/nonexistent/qa11x/path', '')).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot(undefined, [])).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot(handle!.outsideDir, roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('../outside', roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('bad\0path', roots)).toThrow(PathContainmentError);
    expect(() => resolveWorkspaceRoot('missing-subdir', roots)).toThrow(PathContainmentError);

    const outsideFile = path.join(handle.outsideDir, 'escape.txt');
    fs.writeFileSync(outsideFile, 'secret', 'utf8');
    const symPath = path.join(handle.dir, 'link.txt');
    fs.symlinkSync(outsideFile, symPath);

    expect(() => resolveContainedFile(handle!.dir, '../outside/escape.txt')).toThrow(
      PathContainmentError
    );
    expect(() => resolveContainedFile(handle!.dir, 'link.txt')).toThrow(PathContainmentError);

    const symRead = readContainedTextFile(handle.dir, 'link.txt');
    expect(symRead.ok).toBe(false);
    if (!symRead.ok) {
      expect(symRead.reason).toBe('security');
    }

    const subDir = path.join(handle.dir, 'folder');
    fs.mkdirSync(subDir);
    const dirRead = readContainedTextFile(handle.dir, 'folder');
    expect(dirRead.ok).toBe(false);
    if (!dirRead.ok) {
      expect(dirRead.reason).toBe('security');
    }

    const bigFile = path.join(handle.dir, 'big.txt');
    fs.writeFileSync(bigFile, 'x'.repeat(200), 'utf8');
    const bigRead = readContainedTextFile(handle.dir, 'big.txt', 100);
    expect(bigRead.ok).toBe(false);
    if (!bigRead.ok) {
      expect(bigRead.reason).toBe('too_large');
    }

    const missingRead = readContainedTextFile(handle.dir, 'does-not-exist.json');
    expect(missingRead.ok).toBe(false);
    if (!missingRead.ok) {
      expect(missingRead.reason).toBe('missing');
    }
  });

  it('strips prototype-pollution keys and reports invalid JSON safely', () => {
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
  });
});
