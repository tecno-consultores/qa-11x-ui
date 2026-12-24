#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
//
// Real Chromium Playwright + @axe-core/playwright WCAG 2.1 AA E2E verification (REQ-002, REQ-004, REQ-007).
// Runs 100% offline inside mcr.microsoft.com/playwright:v1.65.2-noble at 1280x720.

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as http from 'node:http';
import { createRequire } from 'node:module';
import * as path from 'node:path';

const REPO_ROOT = process.cwd();
const BUNDLE_PATH = path.join(REPO_ROOT, 'dist', 'app', 'studio.html');
const req = createRequire(path.join(REPO_ROOT, 'package.json'));
const { chromium } = req('@playwright/test');
const { default: AxeBuilder } = req('@axe-core/playwright');

assert.ok(fs.existsSync(BUNDLE_PATH), `Single-file bundle missing: ${BUNDLE_PATH}`);
const html = fs.readFileSync(BUNDLE_PATH, 'utf8');

function parseScale(transformAttr) {
  const m = /scale\(([0-9.]+)\)/.exec(transformAttr || '');
  return m ? Number(m[1]) : Number.NaN;
}

async function auditAllTabsAxe(page, label) {
  for (const tabId of ['gates', 'ast', 'forensics', 'sarif']) {
    await page.click(`#tab-${tabId}`);
    await page.locator(`#panel-${tabId}`).waitFor({ state: 'visible' });
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    assert.deepEqual(
      axe.violations,
      [],
      `WCAG 2.1 AA violations on tab=${tabId} profile=${label}: ${JSON.stringify(axe.violations, null, 2)}`
    );
  }
}

const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (request) => failedRequests.push(request.url()));

  await page.setContent(html, { waitUntil: 'load' });
  await page.locator('#panel-gates').waitFor({ state: 'visible' });
  await page.locator('[data-testid="mutation-summary-card"]').waitFor({ state: 'visible' });
  await page.locator('[data-testid="cosign-sidecar-badge"]').waitFor({ state: 'visible' });

  // 1. Dark theme WCAG 2.1 AA across all 4 tabs (ES default)
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'es');
  await auditAllTabsAxe(page, 'dark-es');

  // 2. Light theme toggle + WCAG 2.1 AA across all 4 tabs (ES)
  await page.click('[data-testid="theme-toggle"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  await auditAllTabsAxe(page, 'light-es');

  // 3. EN locale toggle + WCAG 2.1 AA in Light & Dark (REQ-004, REQ-007)
  await page.click('[data-testid="locale-toggle"]');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  await auditAllTabsAxe(page, 'light-en');

  await page.click('[data-testid="theme-toggle"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await auditAllTabsAxe(page, 'dark-en');

  // Restore ES for interactive geometry checks
  await page.click('[data-testid="locale-toggle"]');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'es');

  // 4. In-flow footer geometry & zero horizontal overflow at 1280x720
  await page.click('#tab-ast');
  await page.locator('#ast-svg').waitFor({ state: 'visible' });
  const layoutMetrics = await page.evaluate(() => {
    const svg = document.getElementById('ast-svg');
    const footer = document.querySelector('footer');
    const main = document.querySelector('main');
    const footerStyle = footer ? getComputedStyle(footer) : null;
    const footerBox = footer?.getBoundingClientRect();
    const mainBox = main?.getBoundingClientRect();
    return {
      viewBox: svg?.getAttribute('viewBox') ?? '',
      hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
      footerPosition: footerStyle?.position ?? '',
      footerCollidesMain: footerBox && mainBox ? footerBox.top < mainBox.bottom - 1 : true,
    };
  });
  assert.match(layoutMetrics.viewBox, /^0 0 \d+ \d+$/, 'svg#ast-svg must define valid viewBox');
  assert.equal(layoutMetrics.hasHorizontalOverflow, false, 'Zero horizontal overflow at 1280x720');
  assert.notEqual(layoutMetrics.footerPosition, 'fixed', 'Footer must be in-flow (UI-11X-01)');
  assert.equal(layoutMetrics.footerCollidesMain, false, 'Footer must not collide with <main>');

  // 5. AST interactive zoom clamping [0.35, 2.5], hop depth selector, keyboard shortcuts & Enter/Space node selection
  await page.selectOption('#ast-hop-select', '2');
  assert.equal(await page.locator('#ast-hop-select').inputValue(), '2');

  const readScale = async () =>
    parseScale(await page.locator('#ast-viewport').getAttribute('transform'));
  assert.equal(await readScale(), 1);
  for (let i = 0; i < 12; i += 1) {
    await page.click('#ast-zoom-in');
  }
  assert.equal(await readScale(), 2.5, 'Zoom-in must clamp at 2.5');
  for (let i = 0; i < 18; i += 1) {
    await page.click('#ast-zoom-out');
  }
  assert.equal(await readScale(), 0.35, 'Zoom-out must clamp at 0.35');
  await page.click('#ast-zoom-reset');
  assert.equal(await readScale(), 1, 'Zoom-reset must restore 1');

  const canvasRegion = page.locator('.ast-canvas-wrap');
  await canvasRegion.focus();
  await page.keyboard.press('+');
  assert.ok((await readScale()) > 1.15, 'Keyboard + must zoom in');
  await page.keyboard.press('0');
  assert.equal(await readScale(), 1, 'Keyboard 0 must reset zoom');

  const targetNode = page.locator('g[data-node-id="fn:security:resolveWorkspaceRoot"]');
  await targetNode.focus();
  await page.keyboard.press('Enter');
  await page
    .locator('#ast-detail-panel')
    .getByText('resolveWorkspaceRoot')
    .first()
    .waitFor({ state: 'visible' });

  const secondNode = page.locator('g[data-node-id="fn:workspaceReader:loadWorkspaceState"]');
  await secondNode.focus();
  await page.keyboard.press('Space');
  await page
    .locator('#ast-detail-panel')
    .getByText('loadWorkspaceState')
    .first()
    .waitFor({ state: 'visible' });

  await page.click('[data-testid="send-focus-btn"]');
  await page.locator('footer').getByText('loadWorkspaceState').waitFor({ state: 'visible' });

  // 6. Forensics & SARIF live filter verification
  await page.click('#tab-forensics');
  await page.selectOption('#forensics-dimension-filter', 'repeated_work');
  assert.equal(await page.locator('#panel-forensics tbody tr').count(), 1);

  await page.click('#tab-sarif');
  await page.selectOption('#sarif-severity-filter', 'HIGH');
  assert.equal(await page.locator('#panel-sarif tbody tr').count(), 1);
  await page.fill('#sarif-search-input', 'SEC-PATH-01');
  assert.equal(await page.locator('#panel-sarif tbody tr').count(), 1);
  // Expand SARIF codeFlows disclosure and verify ordered steps + WCAG 2.1 AA
  const codeFlowSummary = page.locator('[data-testid="sarif-codeflows-details"] > summary').first();
  await codeFlowSummary.click();
  await page.locator('[data-testid="sarif-codeflows-details"] ol.code-flow-steps li').first().waitFor({
    state: 'visible',
  });
  assert.equal(
    await page.locator('[data-testid="sarif-codeflows-details"] ol.code-flow-steps li').count(),
    2
  );
  const codeFlowAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  assert.deepEqual(codeFlowAxe.violations, [], 'WCAG 2.1 AA violations on expanded SARIF codeFlows');

  // 7. Multi-viewport UI-11X-01 geometry sweep (375x667, 768x1024, 1440x900)
  for (const vp of [
    { width: 375, height: 667 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    const vpMetrics = await page.evaluate(() => {
      const footer = document.querySelector('footer');
      const main = document.querySelector('main');
      const fStyle = footer ? getComputedStyle(footer) : null;
      const fBox = footer?.getBoundingClientRect();
      const mBox = main?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        footerPos: fStyle?.position ?? '',
        footerCollides: fBox && mBox ? fBox.top < mBox.bottom - 1 : true,
      };
    });
    assert.equal(vpMetrics.overflow, false, `Horizontal overflow at ${vp.width}x${vp.height}`);
    assert.notEqual(vpMetrics.footerPos, 'fixed', `Footer fixed at ${vp.width}x${vp.height}`);
    assert.equal(vpMetrics.footerCollides, false, `Footer collides main at ${vp.width}x${vp.height}`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  // 8. Local 127.0.0.1 SEP-1865 host-iframe sandbox verification (strict SHA-256 CSP, 0 console/CSP errors)
  const hostServer = http.createServer((reqObj, res) => {
    if (reqObj.url === '/studio.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(html);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html lang="en"><body><iframe id="qa11x-host-frame" src="/studio.html" sandbox="allow-scripts allow-same-origin" width="1280" height="720"></iframe></body></html>'
    );
  });
  await new Promise((resolve) => hostServer.listen(0, '127.0.0.1', resolve));
  try {
    const addr = hostServer.address();
    const hostUrl = `http://127.0.0.1:${addr.port}/`;
    const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const hostPage = await hostCtx.newPage();
    const hostErrors = [];
    hostPage.on('pageerror', (err) => hostErrors.push(err.message));
    hostPage.on('console', (msg) => {
      if (msg.type() === 'error') hostErrors.push(msg.text());
    });
    await hostPage.goto(hostUrl, { waitUntil: 'load' });
    const frame = hostPage.frameLocator('#qa11x-host-frame');
    await frame.locator('#panel-gates').waitFor({ state: 'visible' });
    await frame.locator('#tab-ast').click();
    await frame.locator('#ast-svg').waitFor({ state: 'visible' });
    assert.deepEqual(hostErrors, [], `SEP-1865 host-iframe errors: ${hostErrors.join('; ')}`);
    await hostCtx.close();
  } finally {
    await new Promise((resolve) => hostServer.close(resolve));
  }

  // 9. Explicit Refresh button + zero console/page/network errors
  await page.click('[data-testid="refresh-btn"]');
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join('; ')}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(failedRequests, [], `Failed network requests: ${failedRequests.join('; ')}`);

  process.stdout.write(
    '✅ [Playwright + Axe WCAG 2.1 AA] All 4 tabs verified in Dark & Light + EN & ES across 3 viewports + SEP-1865 127.0.0.1 host-iframe (0 violations, 0 console/network errors)\n'
  );
} finally {
  await browser.close();
}
