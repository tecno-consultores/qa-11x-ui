#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// QA-LAB-11X-STD embedded offline laboratory runner for qa-11x-ui.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { inspectValidJsonAst } from '../../dist/server/jsonStrict.js';
import { redactSensitiveText } from '../../dist/server/security.js';
import { loadWorkspaceState } from '../../dist/server/readers/workspaceReader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SCENARIOS_DIR = path.join(__dirname, 'scenarios');

function snapshotDirSha256(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (cur) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, ent.name);
      const rel = path.relative(dir, full);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile() && !ent.isSymbolicLink()) {
        hash.update(rel);
        hash.update('\0');
        hash.update(crypto.createHash('sha256').update(fs.readFileSync(full)).digest());
      }
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function validateManifest(doc, filePath) {
  for (const key of [
    'schema_version',
    'scenario_id',
    'mode',
    'reference_date',
    'clock_phase',
    'expected_exit',
    'required_rules',
    'forbidden_rules',
    'runtime_assertions',
    'security_invariants',
  ]) {
    assert.ok(key in doc, `${filePath}: missing required QA-LAB-11X-STD key '${key}'`);
  }
  assert.equal(doc.runtime_assertions.forbid_silent_skip, true);
  assert.equal(doc.runtime_assertions.zero_footprint_sha256, true);
}

async function runScenario(sid, expected) {
  const rules = new Set();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-ui-lab-'));
  try {
    if (sid === '01-virgin-no-artifacts') {
      const state = loadWorkspaceState(tmp);
      if (state.mode === 'virgin') rules.add('VIRGIN_MODE_OK');
    } else if (sid === '02-nominal-full-studio-snapshot') {
      execFileSync(process.execPath, [path.join(__dirname, 'verify-lab.mjs')], { cwd: REPO_ROOT, stdio: 'pipe' });
      rules.add('EXISTING_VERIFY_LAB_OK');
      const bundle = fs.readFileSync(path.join(REPO_ROOT, 'dist', 'app', 'studio.html'), 'utf8');
      if (bundle.includes('sha256-') && !bundle.includes("'unsafe-inline'")) {
        rules.add('SHA256_CSP_ZERO_UNSAFE_INLINE');
      } else {
        rules.add('UNSAFE_INLINE_CSP');
      }
      const polluted = fs.existsSync(path.join(__dirname, 'fixtures/nominal/graphify-out/graph.json'));
      rules.add(polluted ? 'POLLUTED_GRAPH_JSON' : 'NO_FIXTURE_GRAPH_JSON_POLLUTION');
    } else if (sid === '03-degraded-corrupt-sarif-and-missing-checkpoint') {
      fs.mkdirSync(path.join(tmp, '.agents', '.cache', 'sarif'), { recursive: true });
      fs.writeFileSync(path.join(tmp, '.agents', '.cache', 'sarif', 'bad.sarif'), '{not-valid-json', 'utf8');
      const state = loadWorkspaceState(tmp);
      assert.ok(state && typeof state.mode === 'string');
      rules.add('DEGRADED_GRACEFUL_RECOVERY');
    } else if (sid === '04-trap-deep-json-and-secret-redaction') {
      const deep = `${'{"a":'.repeat(135)}1${'}'.repeat(135)}`;
      const astRes = inspectValidJsonAst(deep);
      if (!astRes.ok) rules.add('JSON_DEPTH_128_REJECTED');

      const red = redactSensitiveText('{"api_key":"super-secret-value-12345","token":"ghp_123456789012345678901234567890123456"}');
      if (!red.includes('super-secret-value-12345') && !red.includes('ghp_')) {
        rules.add('JSON_QUOTED_SECRET_REDACTED');
      } else {
        rules.add('RAW_SECRET_LEAK');
      }

      let travBlocked = false;
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [path.join(REPO_ROOT, 'dist', 'server', 'index.js'), '--roots', tmp, '--stdio'],
        env: { ...process.env, QA11X_UI_APP_HTML: '/etc/passwd' },
        stderr: 'pipe',
      });
      const client = new Client({ name: 'qa-ui-trap', version: '1.0.0' });
      try {
        await client.connect(transport);
        await client.readResource({ uri: 'ui://qa-11x/studio.html' });
      } catch {
        travBlocked = true;
      } finally {
        await client.close().catch(() => {});
      }
      if (travBlocked) rules.add('TRAVERSAL_APP_HTML_BLOCKED');
    } else if (sid === '05-trap-symlink-preview-bundle') {
      const previewScript = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'preview-ui.sh'), 'utf8');
      if (previewScript.includes('QA-UI-003') && previewScript.includes('[ -L ')) {
        rules.add('PREVIEW_SYMLINK_REJECTED');
      }
    } else {
      throw new Error(`Unknown scenario_id: ${sid}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  for (const req of expected.required_rules) {
    assert.ok(rules.has(req), `${sid}: missing required rule ${req} (actual: ${[...rules].join(',')})`);
  }
  for (const forb of expected.forbidden_rules) {
    assert.equal(rules.has(forb), false, `${sid}: forbidden rule ${forb} triggered`);
  }
  return { scenario_id: sid, mode: expected.mode, status: 'PASS', exit_code: expected.expected_exit };
}

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const scIdx = args.indexOf('--scenario');
const filterScenario = scIdx >= 0 ? args[scIdx + 1] : '';

const t0 = Date.now();
const beforeSha = snapshotDirSha256(SCENARIOS_DIR);
const scenarioDirs = fs
  .readdirSync(SCENARIOS_DIR)
  .sort()
  .filter((d) => (!filterScenario || d === filterScenario) && fs.existsSync(path.join(SCENARIOS_DIR, d, 'expected-findings.json')));
assert.ok(scenarioDirs.length > 0, 'forbid_silent_skip: 0 scenarios matched');

const results = [];
for (const dirName of scenarioDirs) {
  const mPath = path.join(SCENARIOS_DIR, dirName, 'expected-findings.json');
  const expected = JSON.parse(fs.readFileSync(mPath, 'utf8'));
  validateManifest(expected, mPath);
  results.push(await runScenario(expected.scenario_id, expected));
}

const afterSha = snapshotDirSha256(SCENARIOS_DIR);
assert.equal(beforeSha, afterSha, 'Zero-Footprint SHA-256 violation');

const payload = {
  schema_version: '1.0.0',
  standard: 'QA-LAB-11X-STD',
  repo: 'qa-11x-ui',
  status: 'PASS',
  scenarios_passed: results.length,
  zero_footprint_sha256: afterSha.slice(0, 16),
  duration_s: Number(((Date.now() - t0) / 1000).toFixed(3)),
  results,
};
if (jsonMode) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
} else {
  process.stdout.write(`PASS qa-11x-ui QA-LAB-11X-STD (${results.length}/${results.length} scenarios, zero-footprint=${afterSha.slice(0, 12)})\n`);
}
