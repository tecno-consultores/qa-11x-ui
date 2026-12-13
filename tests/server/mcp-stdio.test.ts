// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { STUDIO_MIME_TYPE, STUDIO_RESOURCE_URI } from '../../src/shared/contracts.js';
import { createStudioServer } from '../../src/server/studioServer.js';
import {
  createTempWorkspaces,
  populateNominalWorkspace,
  type TempWorkspaceHandle,
} from '../helpers/trimodalFixtures.js';

let handle: TempWorkspaceHandle | null = null;

afterEach(() => {
  handle?.cleanup();
  handle = null;
});

describe('MCP App Server Protocol (InMemoryTransport & Real Stdio dist/server/index.js)', () => {
  it('verifies tool metadata, APP_ONLY visibility, resource MIME, and containment over InMemoryTransport', async () => {
    handle = createTempWorkspaces();
    populateNominalWorkspace(handle.dir);
    const fakeHtml = path.join(handle.dir, 'bundle.html');
    fs.writeFileSync(
      fakeHtml,
      '<!doctype html><html><body><div id="app"></div></body></html>',
      'utf8'
    );

    const server = createStudioServer({
      allowedRoots: [handle.dir],
      appHtmlPath: fakeHtml,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'qa-unit-client', version: '0.1.0' });

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsList = await client.listTools();
      const toolMap = new Map(toolsList.tools.map((t) => [t.name, t]));
      expect([...toolMap.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
        'app_load_ast_graph',
        'app_load_sarif_summary',
        'app_load_session_forensics',
        'app_load_workspace_state',
        'open_qa11x_studio',
      ]);

      const openMeta = toolMap.get('open_qa11x_studio')?._meta as Record<string, unknown>;
      expect((openMeta?.ui as Record<string, unknown>)?.resourceUri).toBe(STUDIO_RESOURCE_URI);
      const agyUi = openMeta?.['com.google.antigravity/ui'] as {
        entrypoints: Array<{ type: string; title: string }>;
      };
      expect(agyUi.entrypoints).toEqual([
        { type: 'aux_pane', title: 'QA-11X Studio' },
        { type: 'global', title: 'QA-11X Studio' },
      ]);

      for (const appTool of [
        'app_load_workspace_state',
        'app_load_ast_graph',
        'app_load_session_forensics',
        'app_load_sarif_summary',
      ]) {
        const meta = toolMap.get(appTool)?._meta as { ui?: { visibility?: string[] } };
        expect(meta?.ui?.visibility).toEqual(['app']);
      }

      const openEmpty = await client.callTool({ name: 'open_qa11x_studio', arguments: {} });
      expect(openEmpty.isError).not.toBe(true);
      expect((openEmpty.structuredContent as Record<string, unknown>)?.initialTab).toBe('gates');

      const openAstTab = await client.callTool({
        name: 'open_qa11x_studio',
        arguments: { workspace_path: handle.dir, initial_tab: 'ast' },
      });
      expect((openAstTab.structuredContent as Record<string, unknown>)?.initialTab).toBe('ast');

      const wsRes = await client.callTool({ name: 'app_load_workspace_state', arguments: {} });
      expect((wsRes.structuredContent as Record<string, unknown>)?.mode).toBe('nominal');

      const astRes = await client.callTool({
        name: 'app_load_ast_graph',
        arguments: { selected_node_id: 'n1', max_nodes: 50 },
      });
      expect((astRes.structuredContent as Record<string, unknown>)?.totalNodes).toBe(3);

      const diagRes = await client.callTool({ name: 'app_load_session_forensics', arguments: {} });
      expect((diagRes.structuredContent as Record<string, unknown>)?.totalFindings).toBe(2);

      const sarifRes = await client.callTool({
        name: 'app_load_sarif_summary',
        arguments: { severity: 'CRITICAL', page: 1, page_size: 10 },
      });
      expect((sarifRes.structuredContent as Record<string, unknown>)?.totalFindings).toBe(1);

      const escapeRes = await client.callTool({
        name: 'app_load_workspace_state',
        arguments: { workspace_path: handle.outsideDir },
      });
      expect(escapeRes.isError).toBe(true);

      const readRes = await client.readResource({ uri: STUDIO_RESOURCE_URI });
      expect(readRes.contents[0]?.mimeType).toBe(STUDIO_MIME_TYPE);
      expect((readRes.contents[0] as { text?: string })?.text).toContain('<!doctype html>');
    } finally {
      await client.close();
      await server.close();
    }

    // Virgin workspace over InMemoryTransport (covers virgin open summary & defaultStudioHtmlPath)
    const virginWs = createTempWorkspaces();
    const virginServer = createStudioServer({ defaultWorkspace: virginWs.dir });
    const [cv, sv] = InMemoryTransport.createLinkedPair();
    const clientV = new Client({ name: 'qa-unit-virgin', version: '0.1.0' });
    await Promise.all([virginServer.connect(sv), clientV.connect(cv)]);
    try {
      const openVirgin = await clientV.callTool({ name: 'open_qa11x_studio', arguments: {} });
      const text = (openVirgin.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(text).toContain('NO_ATTESTATION');
      expect(text).toContain('ast=missing');
    } finally {
      await clientV.close();
      await virginServer.close();
      virginWs.cleanup();
    }

    // Degraded workspace with blocked breaker over InMemoryTransport
    const degWs = createTempWorkspaces();
    fs.mkdirSync(path.join(degWs.dir, '.agents', '.cache'), { recursive: true });
    fs.writeFileSync(
      path.join(degWs.dir, '.agents', '.cache', 'certify_state.json'),
      JSON.stringify({
        sessions: {
          'main:1': {
            updated_at: '2026-12-13T00:00:00Z',
            stage_runs: { lint: [{ fingerprints: ['f1'] }] },
            streaks: { lint: 3 },
            oscillations: { lint: 0 },
          },
        },
      }),
      'utf8'
    );
    const missingHtmlServer = createStudioServer({
      defaultWorkspace: degWs.dir,
      appHtmlPath: path.join(degWs.dir, 'does-not-exist.html'),
    });
    const [c2, s2] = InMemoryTransport.createLinkedPair();
    const client2 = new Client({ name: 'qa-unit-client-2', version: '0.1.0' });
    await Promise.all([missingHtmlServer.connect(s2), client2.connect(c2)]);
    try {
      const openBlocked = await client2.callTool({ name: 'open_qa11x_studio', arguments: {} });
      const text = (openBlocked.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(text).toContain('breaker=BLOCKED');
      await expect(client2.readResource({ uri: STUDIO_RESOURCE_URI })).rejects.toThrow(
        'Studio single-file HTML bundle not found'
      );
    } finally {
      await client2.close();
      await missingHtmlServer.close();
      degWs.cleanup();
    }
  });

  it('boots real compiled dist/server/index.js over stdio and serves ui://qa-11x/studio.html', async () => {
    const repoRoot = process.cwd();
    const serverEntry = path.join(repoRoot, 'dist', 'server', 'index.js');
    expect(fs.existsSync(serverEntry)).toBe(true);

    // Verify QA-CLI-TTY-01 CLI help & version flags exit immediately without hanging
    const helpOut = execFileSync(process.execPath, [serverEntry, '--help'], { encoding: 'utf8' });
    expect(helpOut).toContain('qa-11x-ui');
    expect(helpOut).toContain('--stdio');
    const verOut = execFileSync(process.execPath, [serverEntry, '--version'], { encoding: 'utf8' });
    expect(verOut.trim()).toBe('qa-11x-ui 0.1.0');

    handle = createTempWorkspaces();
    populateNominalWorkspace(handle.dir);

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [serverEntry, '--workspace', handle.dir, '--stdio'],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'qa-stdio-client', version: '0.1.0' });
    await client.connect(transport);

    try {
      const { tools } = await client.listTools();
      const openTool = tools.find((t) => t.name === 'open_qa11x_studio');
      expect(openTool).toBeDefined();
      const openMeta = openTool?._meta as Record<string, unknown>;
      expect((openMeta?.ui as Record<string, unknown>)?.resourceUri).toBe(STUDIO_RESOURCE_URI);

      const appTools = tools.filter((t) => t.name.startsWith('app_'));
      expect(appTools).toHaveLength(4);
      for (const t of appTools) {
        expect((t._meta as { ui?: { visibility?: string[] } })?.ui?.visibility).toEqual(['app']);
      }

      const res = await client.readResource({ uri: STUDIO_RESOURCE_URI });
      const first = res.contents[0] as { mimeType?: string; text?: string };
      expect(first?.mimeType).toBe(STUDIO_MIME_TYPE);
      expect(first?.text).toContain('<!doctype html>');
      expect(first?.text).toContain('<div id="app"></div>');
      expect(first?.text).not.toMatch(/<script\b[^>]*\bsrc=["']https?:\/\//i);
    } finally {
      await client.close();
    }
  });
});
