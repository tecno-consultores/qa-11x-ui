// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as fs from 'node:fs';
import * as path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { STUDIO_RESOURCE_URI } from '../../src/shared/contracts.js';
import {
  createStudioServer,
  RESOURCE_META,
  STUDIO_SERVER_VERSION,
} from '../../src/server/studioServer.js';
import { inspectValidJsonAst } from '../../src/server/jsonStrict.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
const EXPECTED_APP_TOOLS = [
  'app_list_workspaces',
  'app_load_ast_graph',
  'app_load_sarif_summary',
  'app_load_session_forensics',
  'app_load_workspace_state',
];

function readStrictFile(relPath: string): Record<string, unknown> {
  const fullPath = path.join(REPO_ROOT, relPath);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const inspected = inspectValidJsonAst(raw);
  expect(inspected.ok).toBe(true);
  return JSON.parse(raw) as Record<string, unknown>;
}

function getVisibility(tool: { _meta?: Record<string, unknown> }): string[] {
  const uiMeta = tool._meta?.ui as { visibility?: string[] } | undefined;
  return Array.isArray(uiMeta?.visibility) ? uiMeta.visibility : [];
}

describe('REQ-003 & REQ-006 v1.1.0 SEP-1865 and Antigravity plugin contract freeze', () => {
  it('freezes schemas and package/server/plugin version parity at 1.1.2', () => {
    const pkg = readStrictFile('package.json');
    const srv = readStrictFile('server.json');
    const plugin = readStrictFile('.antigravity-plugin/plugin.json');
    const sepSchema = readStrictFile('schemas/sep1865-server-contract.v1.schema.json');
    const pluginSchema = readStrictFile('schemas/antigravity-plugin.v1.schema.json');

    expect(STUDIO_SERVER_VERSION).toBe('1.1.2');
    expect(pkg.version).toBe('1.1.2');
    expect(srv.version).toBe('1.1.2');
    expect(plugin.version).toBe('1.1.2');
    expect(plugin.name).toBe('qa-11x-ui');
    expect(plugin.homepage).toBe('https://github.com/tecno-consultores/qa-11x-ui');
    expect(sepSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(pluginSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(RESOURCE_META.ui.csp).toEqual({
      connectDomains: [],
      resourceDomains: [],
      frameDomains: [],
    });
  });

  it('enforces 1 model tool, 5 app-only loaders, empty CSP, and < 2 MiB single-file bundle', async () => {
    const server = createStudioServer({ allowedRoots: [REPO_ROOT] });
    const client = new Client({ name: 'v100-contract-test', version: '1.0.0' });
    const [clientTx, serverTx] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTx), client.connect(clientTx)]);

    try {
      const { tools } = await client.listTools();
      const modelTools = tools
        .filter((t) => !getVisibility(t).includes('app') || getVisibility(t).includes('model'))
        .map((t) => t.name);
      const appTools = tools
        .filter((t) => getVisibility(t).includes('app') && !getVisibility(t).includes('model'))
        .map((t) => t.name)
        .sort((a, b) => a.localeCompare(b));

      expect(modelTools).toEqual(['open_qa11x_studio']);
      expect(appTools).toEqual(EXPECTED_APP_TOOLS);

      const res = await client.readResource({ uri: STUDIO_RESOURCE_URI });
      const item = res.contents[0] as {
        mimeType?: string;
        text?: string;
        _meta?: { ui?: { csp?: Record<string, unknown[]> } };
      };
      expect(item.mimeType).toBe('text/html;profile=mcp-app');
      expect(item._meta?.ui?.csp).toEqual({
        connectDomains: [],
        resourceDomains: [],
        frameDomains: [],
      });
      expect(Buffer.byteLength(item.text ?? '', 'utf8')).toBeLessThan(MAX_BUNDLE_BYTES);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
