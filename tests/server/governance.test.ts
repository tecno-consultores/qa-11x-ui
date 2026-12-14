// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseJsonSafe } from '../../src/server/security.js';

const REPO_ROOT = process.cwd();
const ALLOWED_GOV_VALUES = new Set(['enabled', 'declined', 'legacy_preserved']);
const EXPECTED_ECOSYSTEM_REPOS = [
  'tecno-consultores/qa-11x-ecosystem',
  'tecno-consultores/qa-11x',
  'tecno-consultores/qa-11x-website',
  'tecno-consultores/qa-11x-lab',
  'tecno-consultores/qa-11x-fleet-sync',
  'tecno-consultores/qa-11x-ci-adapters',
  'tecno-consultores/qa-11x-compliance-bundle',
  'tecno-consultores/qa-11x-hub',
  'tecno-consultores/qa-11x-ui',
  'tecno-consultores/qa-11x-bench',
] as const;

function readRepoJson(relPath: string): Record<string, unknown> {
  const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
  const parsed = parseJsonSafe(raw);
  expect(parsed.ok, `${relPath} must parse without duplicate keys`).toBe(true);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  return parsed.value as Record<string, unknown>;
}

describe('Enterprise Governance, Publishing Metadata & CALM Contracts — REQ-005, REQ-008', () => {
  it('REQ-005: aligns scoped package.json, server.json, plugin.json, executable publicar-mcp.sh & read-only CI', () => {
    const pkg = readRepoJson('package.json');
    const srv = readRepoJson('server.json');
    const plugin = readRepoJson('.antigravity-plugin/plugin.json');

    expect(pkg.name).toBe('@sinfallas/qa-11x-ui');
    expect((pkg.publishConfig as { access?: string })?.access).toBe('public');
    expect(pkg.mcpName).toBe('io.github.tecno-consultores/qa-11x-ui');
    expect(srv.name).toBe(pkg.mcpName);
    expect(srv.version).toBe(pkg.version);
    expect(plugin.version).toBe(pkg.version);
    expect((plugin.author as { url?: string })?.url).toBe('https://qa-11x.tecnoconsultores.net/');

    const packages = srv.packages as Array<{
      identifier: string;
      version: string;
      transport: { type: string };
    }>;
    expect(packages[0]?.identifier).toBe('@sinfallas/qa-11x-ui');
    expect(packages[0]?.version).toBe(pkg.version);
    expect(packages[0]?.transport?.type).toBe('stdio');

    // QA-GIT-MODE-01: scripts/publicar-mcp.sh must be executable on disk
    const pubStat = fs.statSync(path.join(REPO_ROOT, 'scripts', 'publicar-mcp.sh'));
    expect(pubStat.mode & 0o111).not.toBe(0);

    // QA-GIT-GATE-01: verification-only CI workflow
    const ciYml = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ciYml).toContain('contents: read');
    expect(ciYml).toContain('persist-credentials: false');
    expect(ciYml).not.toMatch(/pnpm\s+publish|npm\s+publish|git\s+push/i);
  });

  it('REQ-008: enforces enterprise .qa-11x.json v3, valid FINOS CALM 1.2 model, 10-repo ecosystem links & zero host paths', () => {
    const cfg = readRepoJson('.qa-11x.json');
    expect(cfg.schemaVersion).toBe(3);
    expect(cfg.tier).toBe('enterprise');
    expect(cfg.tierConfirmedByUser).toBe(true);
    expect(cfg.ruleZeroEphemeralDocker).toBe(true);
    expect(cfg.roadmapPolicy).toBe('living');
    const govDocs = cfg.governanceDocs as Record<string, string>;
    expect(govDocs['ROADMAP.md']).toBe('enabled');
    for (const val of Object.values(govDocs)) {
      expect(ALLOWED_GOV_VALUES.has(val)).toBe(true);
    }

    const calm = readRepoJson('architecture/qa-11x-ui.calm.json');
    expect(calm.$schema).toBe('https://calm.finos.org/release/1.2/meta/calm.json');
    expect(Array.isArray(calm.nodes)).toBe(true);
    expect(Array.isArray(calm.relationships)).toBe(true);
    expect(typeof calm.controls).toBe('object');

    for (const docRel of [
      'README.md',
      'README.es.md',
      'TESTING.md',
      'TESTING.es.md',
      'CHANGELOG.md',
      'CHANGELOG.es.md',
      'ROADMAP.md',
      'ROADMAP.es.md',
    ]) {
      const content = fs.readFileSync(path.join(REPO_ROOT, docRel), 'utf8');
      expect(content, `${docRel} must not contain stale sinfallas/qa-11x-* links`).not.toMatch(
        /github\.com\/sinfallas\/qa-11x-/i
      );
      expect(content, `${docRel} must not leak local host paths (SEC-06)`).not.toMatch(
        /\/home\/[a-z0-9._-]+\/|\/Users\/[a-z0-9._-]+\//i
      );
    }

    for (const readmeRel of ['README.md', 'README.es.md']) {
      const content = fs.readFileSync(path.join(REPO_ROOT, readmeRel), 'utf8');
      for (const repoSlug of EXPECTED_ECOSYSTEM_REPOS) {
        expect(content, `${readmeRel} must reference ${repoSlug}`).toContain(repoSlug);
      }
    }
  });
});
