// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Bounded in-memory mtime/size cache for read-only AST and SARIF artifact parsers.

import * as fs from 'node:fs';
import * as path from 'node:path';

const MAX_CACHE_ENTRIES = 64;

export interface CachedEntry<T> {
  readonly signature: string;
  readonly value: T;
}

export class BoundedFileCache<T> {
  private readonly entries = new Map<string, CachedEntry<T>>();

  get(key: string, signature: string): T | undefined {
    const hit = this.entries.get(key);
    return hit && hit.signature === signature ? hit.value : undefined;
  }

  set(key: string, signature: string, value: T): void {
    if (this.entries.size >= MAX_CACHE_ENTRIES && !this.entries.has(key)) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) {
        this.entries.delete(oldest);
      }
    }
    this.entries.set(key, { signature, value });
  }

  clear(): void {
    this.entries.clear();
  }
}

export function statSignatureForFile(absPath: string): string {
  const stat = fs.lstatSync(absPath, { throwIfNoEntry: false });
  if (!stat) {
    return 'missing';
  }
  if (stat.isSymbolicLink()) {
    return 'symlink';
  }
  return `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
}

export function computeFilesSignature(workspaceRoot: string, relPaths: readonly string[]): string {
  return relPaths
    .map((rel) => `${rel}=${statSignatureForFile(path.join(workspaceRoot, rel))}`)
    .join('|');
}
