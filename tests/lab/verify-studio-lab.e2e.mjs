// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Embedded offline Playwright + @axe-core/playwright lab on real fixture snapshots (REQ-004, REQ-006, REQ-007).

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { loadAstGraph } from '../../dist/server/readers/astGraphReader.js';
import { loadSessionForensics } from '../../dist/server/readers/forensicsReader.js';
import { loadSarifSummary } from '../../dist/server/readers/sarifReader.js';
import { loadWorkspaceState } from '../../dist/server/readers/workspaceReader.js';

const REPO_ROOT = process.cwd();
const BUNDLE_PATH = path.join(REPO_ROOT, 'dist', 'app', 'studio.html');
const NOMINAL_DIR = path.join(REPO_ROOT, 'tests', 'lab', 'fixtures', 'nominal');
const DEGRADED_DIR = path.join(REPO_ROOT, 'tests', 'lab', 'fixtures', 'degraded');
const req = createRequire(path.join(REPO_ROOT, 'package.json'));
const { chromium } = req('@playwright/test');
const { default: AxeBuilder } = req('@axe-core/playwright');

assert.ok(fs.existsSync(BUNDLE_PATH), `Single-file bundle missing: ${BUNDLE_PATH}`);
const html = fs.readFileSync(BUNDLE_PATH, 'utf8');

function buildSnapshotFromFixture(dir) {
  return {
    initialTab: 'gates',
    workspace: loadWorkspaceState(dir),
    ast: loadAstGraph(dir, { page: 1, pageSize: 150, hopDepth: 2 }),
    forensics: loadSessionForensics(dir),
    sarif: loadSarifSummary(dir),
  };
}

function injectSnapshotIntoHtml(bundleHtml, snapshot) {
  const safeJson = JSON.stringify(snapshot)
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
  const scriptTag = `<script>window.__QA11X_STANDALONE_SNAPSHOT__ = ${safeJson};</script>`;
  assert.ok(bundleHtml.includes('</head>'), 'Expected </head> marker in studio.html');
  return bundleHtml.replace('</head>', `${scriptTag}</head>`);
}

async function auditAllTabs(page, label) {
  for (const tabId of ['gates', 'ast', 'forensics', 'sarif']) {
    await page.click(`#tab-${tabId}`);
    await page.locator(`#panel-${tabId}`).waitFor({ state: 'visible' });
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    assert.deepEqual(
      axe.violations,
      [],
      `WCAG 2.1 AA violation on ${label} tab=${tabId}: ${JSON.stringify(axe.violations, null, 2)}`
    );
  }
}

function materializeDegradedWorkspace() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-ui-lab-e2e-degraded-'));
  fs.cpSync(DEGRADED_DIR, tmpDir, { recursive: true });
  fs.renameSync(
    path.join(tmpDir, 'graphify-out', 'graph.cyclic.fixture.json'),
    path.join(tmpDir, 'graphify-out', 'graph.json')
  );
  return tmpDir;
}

const nominalSnap = buildSnapshotFromFixture(NOMINAL_DIR);
const runtimeDegradedDir = materializeDegradedWorkspace();
let degradedSnap;
try {
  degradedSnap = buildSnapshotFromFixture(runtimeDegradedDir);
} finally {
  fs.rmSync(runtimeDegradedDir, { recursive: true, force: true });
}
const browser = await chromium.launch({ headless: true });

try {
  // 1. Nominal fixture (lang: en from .qa-11x.json): Dark & Light in EN + toggle to ES
  const ctxNom = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageNom = await ctxNom.newPage();
  const errors = [];
  pageNom.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  pageNom.on('pageerror', (e) => errors.push(e.message));
  pageNom.on('requestfailed', (r) => errors.push(`net:${r.url()}`));

  await pageNom.setContent(injectSnapshotIntoHtml(html, nominalSnap), { waitUntil: 'load' });
  await pageNom.locator('#panel-gates').waitFor({ state: 'visible' });

  // Verify EN auto-selected from nominal .qa-11x.json, CI gate card & valid SHA-256 badge visible
  await pageNom.locator('[data-testid="ci-gate-card"]').waitFor({ state: 'visible' });
  await pageNom.waitForFunction(() => document.documentElement.lang === 'en');
  assert.equal(await pageNom.evaluate(() => document.documentElement.lang), 'en');
  const nomBadge = pageNom.locator('[data-testid="attestation-integrity-badge"]');
  await nomBadge.waitFor({ state: 'visible' });
  assert.match((await nomBadge.textContent()) ?? '', /VALID/);
  await auditAllTabs(pageNom, 'nominal-dark-en');

  await pageNom.click('[data-testid="theme-toggle"]');
  await auditAllTabs(pageNom, 'nominal-light-en');

  await pageNom.click('[data-testid="locale-toggle"]');
  assert.equal(await pageNom.evaluate(() => document.documentElement.lang), 'es');
  await auditAllTabs(pageNom, 'nominal-light-es');
  await ctxNom.close();

  // 2. Degraded fixture: tampered attestation banner, AST pagination (>250) + cycle/boundary badges
  const ctxDeg = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const pageDeg = await ctxDeg.newPage();
  pageDeg.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  pageDeg.on('pageerror', (e) => errors.push(e.message));
  pageDeg.on('requestfailed', (r) => errors.push(`net:${r.url()}`));

  await pageDeg.setContent(injectSnapshotIntoHtml(html, degradedSnap), { waitUntil: 'load' });
  await pageDeg.locator('#panel-gates').waitFor({ state: 'visible' });
  const degBadge = pageDeg.locator('[data-testid="attestation-integrity-badge"]');
  await degBadge.waitFor({ state: 'visible' });
  assert.match((await degBadge.textContent()) ?? '', /TAMPERED/);
  await auditAllTabs(pageDeg, 'degraded-dark-es');
  await pageDeg.click('#tab-ast');
  await pageDeg.locator('[data-testid="ast-pagination"]').waitFor({ state: 'visible' });
  await pageDeg.locator('[data-testid="ast-boundaries-summary"]').waitFor({ state: 'visible' });
  await ctxDeg.close();

  assert.deepEqual(errors, [], `Console/page/network errors in lab E2E: ${errors.join('; ')}`);
  process.stdout.write(
    '✅ [qa-lab-e2e] Real nominal & degraded fixtures passed Playwright + Axe WCAG 2.1 AA (Dark/Light, EN/ES, 0 errors).\n'
  );
} finally {
  await browser.close();
}
