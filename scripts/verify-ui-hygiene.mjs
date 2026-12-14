#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Static UI hygiene gate: 0 dynamic HTML sinks, 0 orphan .vue files, bundle < 2 MiB, strict CSP & 0 external origins

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO_ROOT = process.cwd();
const SRC_DIR = path.join(REPO_ROOT, 'src');
const COMPONENTS_DIR = path.join(SRC_DIR, 'app', 'components');
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
const FORBIDDEN_VUE_DIRECTIVE = ['v', 'html'].join('-');
const FORBIDDEN_DOM_SINK = `.${['inner', 'HTML'].join('')}`;

function resolveBundlePath(argv) {
  const idx = argv.indexOf('--bundle');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return path.join(REPO_ROOT, 'dist', 'app', 'studio.html');
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

const BUNDLE_PATH = resolveBundlePath(process.argv.slice(2));
const skipSrcAudit = process.argv.includes('--bundle-only');

let vueComponentsCount = 0;

if (!skipSrcAudit) {
  const srcFiles = walkFiles(SRC_DIR);
  const allSrcText = srcFiles.map((f) => ({ file: f, text: fs.readFileSync(f, 'utf8') }));

  // 1. Zero dynamic raw-HTML sinks in src/
  const forbiddenSinks = [];
  for (const { file, text } of allSrcText) {
    if (text.includes(FORBIDDEN_VUE_DIRECTIVE) || text.includes(FORBIDDEN_DOM_SINK)) {
      forbiddenSinks.push(path.relative(REPO_ROOT, file));
    }
  }
  assert.deepEqual(
    forbiddenSinks,
    [],
    `Forbidden raw HTML sink (${FORBIDDEN_VUE_DIRECTIVE}/${FORBIDDEN_DOM_SINK}) detected in: ${forbiddenSinks.join(', ')}`
  );

  // 2. Zero orphan .vue components
  const vueComponents = fs.readdirSync(COMPONENTS_DIR).filter((name) => name.endsWith('.vue'));
  vueComponentsCount = vueComponents.length;
  const orphanComponents = [];
  for (const comp of vueComponents) {
    const referenced = allSrcText.some(
      ({ file, text }) => path.basename(file) !== comp && text.includes(comp)
    );
    if (!referenced) {
      orphanComponents.push(comp);
    }
  }
  assert.deepEqual(
    orphanComponents,
    [],
    `Orphan .vue components detected: ${orphanComponents.join(', ')}`
  );
}

// 3. Single-file HTML bundle size < 2 MiB, defense-in-depth CSP, zero raw sinks & zero external origins
assert.ok(fs.existsSync(BUNDLE_PATH), `Single-file bundle missing at ${BUNDLE_PATH}`);
const stat = fs.statSync(BUNDLE_PATH);
assert.ok(
  stat.size > 0 && stat.size < MAX_BUNDLE_BYTES,
  `Bundle size ${stat.size} bytes violates limit (< ${MAX_BUNDLE_BYTES} bytes)`
);
const html = fs.readFileSync(BUNDLE_PATH, 'utf8');

assert.equal(
  /<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*connect-src\s+'none'[^>]*>/i.test(
    html
  ),
  true,
  'Missing defense-in-depth <meta http-equiv="Content-Security-Policy"> with connect-src \'none\' in bundle'
);
assert.equal(
  html.includes(FORBIDDEN_VUE_DIRECTIVE),
  false,
  `Forbidden ${FORBIDDEN_VUE_DIRECTIVE} directive detected in single-file bundle`
);
assert.equal(
  /<script\b[^>]*\bsrc=["'](?:https?:)?\/\//i.test(html),
  false,
  'External <script src="http..."> detected in single-file bundle'
);
assert.equal(
  /<link\b[^>]*\bhref=["'](?:https?:)?\/\//i.test(html),
  false,
  'External <link href="http..."> detected in single-file bundle'
);
assert.equal(
  /<img\b[^>]*\bsrc=["'](?:https?:)?\/\//i.test(html),
  false,
  'External <img src="http..."> detected in single-file bundle'
);
assert.equal(
  /url\(\s*["']?(?:https?:|\/\/)/i.test(html),
  false,
  'External CSS url(http...) origin detected in single-file bundle'
);
assert.equal(
  /\bfetch\s*\(/i.test(html),
  false,
  'Outbound fetch( call detected in single-file bundle'
);

process.stdout.write(
  `✔ [UI Hygiene] 0 ${FORBIDDEN_VUE_DIRECTIVE}/${FORBIDDEN_DOM_SINK}, 0 orphan .vue (${vueComponentsCount} active), CSP meta verified, bundle=${stat.size} bytes (< 2 MiB), 0 external origins.\n`
);
