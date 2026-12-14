// @vitest-environment jsdom
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { afterEach, describe, expect, it, vi } from 'vitest';

interface MockAppInstance {
  ontoolinput?: (params: { arguments?: unknown }) => void;
  ontoolresult?: (result: { structuredContent?: unknown }) => void;
  onhostcontextchanged?: (ctx: Record<string, unknown>) => void;
  callServerTool: ReturnType<typeof vi.fn>;
  updateModelContext: ReturnType<typeof vi.fn>;
  sendMessage: ReturnType<typeof vi.fn>;
}

interface MockBridgeState {
  shouldFailConnect: boolean;
  toolResponses: Record<string, unknown> | null;
  hostContext: Record<string, unknown> | undefined;
  capabilities: Record<string, unknown> | undefined;
  callOrder: string[];
  lastApp: MockAppInstance | null;
  applyDocumentTheme: ReturnType<typeof vi.fn>;
  applyHostStyleVariables: ReturnType<typeof vi.fn>;
}

const mockState = vi.hoisted((): MockBridgeState => ({
  shouldFailConnect: false,
  toolResponses: null,
  hostContext: {
    theme: 'light',
    locale: 'en-US',
    styles: { variables: { '--color-background-primary': '#ffffff' } },
  },
  capabilities: {
    updateModelContext: true,
    message: true,
  },
  callOrder: [],
  lastApp: null,
  applyDocumentTheme: vi.fn(),
  applyHostStyleVariables: vi.fn(),
}));

vi.mock('@modelcontextprotocol/ext-apps', () => {
  class MockApp {
    ontoolinput?: (params: { arguments?: unknown }) => void;
    ontoolresult?: (result: { structuredContent?: unknown }) => void;
    onhostcontextchanged?: (ctx: Record<string, unknown>) => void;
    callServerTool = vi.fn((req: { name: string; arguments: Record<string, unknown> }) =>
      Promise.resolve({
        structuredContent: mockState.toolResponses
          ? mockState.toolResponses[req.name]
          : { echoedTool: req.name, echoedArgs: req.arguments },
      })
    );
    updateModelContext = vi.fn(() => Promise.resolve({}));
    sendMessage = vi.fn(() => Promise.resolve({}));

    constructor() {
      mockState.lastApp = this;
    }

    connect(): Promise<void> {
      if (this.ontoolinput && this.ontoolresult && this.onhostcontextchanged) {
        mockState.callOrder.push('handlers_registered_before_connect');
      }
      if (mockState.shouldFailConnect) {
        return Promise.reject(new Error('No MCP host available'));
      }
      return Promise.resolve();
    }

    getHostContext(): Record<string, unknown> | undefined {
      return mockState.hostContext;
    }

    getHostCapabilities(): Record<string, unknown> | undefined {
      return mockState.capabilities;
    }
  }

  return {
    App: MockApp,
    applyDocumentTheme: mockState.applyDocumentTheme,
    applyHostStyleVariables: mockState.applyHostStyleVariables,
  };
});

import { flushPromises, mount } from '@vue/test-utils';
import StudioApp from '../../src/app/StudioApp.vue';
import {
  connectStudioClient,
  createStandaloneStudioClient,
} from '../../src/app/bridge/studioBridge.js';
import { createDefaultStandaloneSnapshot } from '../../src/app/bridge/standaloneSnapshot.js';

const originalParent = Object.getOwnPropertyDescriptor(window, 'parent');

function simulateIframe(inside: boolean): void {
  Object.defineProperty(window, 'parent', {
    configurable: true,
    value: inside ? {} : window,
  });
}

afterEach(() => {
  if (originalParent) {
    Object.defineProperty(window, 'parent', originalParent);
  }
  delete window.__QA11X_STANDALONE_SNAPSHOT__;
  mockState.shouldFailConnect = false;
  mockState.toolResponses = null;
  mockState.callOrder = [];
  mockState.applyDocumentTheme.mockClear();
  mockState.applyHostStyleVariables.mockClear();
  mockState.hostContext = {
    theme: 'light',
    locale: 'en-US',
    styles: { variables: { '--color-background-primary': '#ffffff' } },
  };
  mockState.capabilities = { updateModelContext: true, message: true };
});

describe('studioBridge.ts — REQ-002, REQ-003, REQ-004 SEP-1865 MCP lifecycle, isError diagnostics & locale', () => {
  it('REQ-003 & REQ-004: registers handlers before connect(), applies host theme+locale, routes all 5 app_* tools & propagates redacted isError', async () => {
    simulateIframe(true);
    const onHostTheme = vi.fn();
    const onHostLocale = vi.fn();
    const onOpenContext = vi.fn();

    const client = await connectStudioClient({ onHostTheme, onHostLocale, onOpenContext });
    expect(client.runtimeMode).toBe('mcp');
    expect(mockState.callOrder).toEqual(['handlers_registered_before_connect']);
    expect(mockState.applyDocumentTheme).toHaveBeenCalledWith('light');
    expect(mockState.applyHostStyleVariables).toHaveBeenCalledWith({
      '--color-background-primary': '#ffffff',
    });
    expect(onHostTheme).toHaveBeenCalledWith('light');
    expect(onHostLocale).toHaveBeenCalledWith('en');

    // Trigger host callbacks
    mockState.lastApp?.ontoolinput?.({
      arguments: { workspace_path: '/repo/a', initial_tab: 'ast' },
    });
    expect(onOpenContext).toHaveBeenCalledWith({ workspacePath: '/repo/a', initialTab: 'ast' });

    mockState.lastApp?.ontoolinput?.({ arguments: 'not-an-object' });
    mockState.lastApp?.ontoolinput?.({ arguments: { initial_tab: 'invalid' } });
    mockState.lastApp?.ontoolresult?.({ structuredContent: { initialTab: 'sarif' } });
    mockState.lastApp?.ontoolresult?.({ structuredContent: undefined });
    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark', locale: 'es-ES', styles: {} });
    expect(onHostTheme).toHaveBeenCalledWith('dark');
    expect(onHostLocale).toHaveBeenCalledWith('es');

    // Route all 5 app-only tools (incl. app_list_workspaces + AST pagination/hop_depth)
    await client.listWorkspaces();
    await client.loadWorkspaceState('/repo/a');
    await client.loadAstGraph({
      workspacePath: '/repo/a',
      query: 'main',
      selectedNodeId: 'n1',
      maxNodes: 20,
      page: 2,
      pageSize: 20,
      hopDepth: 3,
    });
    await client.loadSessionForensics('/repo/a', '.agents/artifacts/diag.json');
    await client.loadSarifSummary({
      workspacePath: '/repo/a',
      severity: 'HIGH',
      query: 'SEC',
      page: 2,
      pageSize: 10,
    });
    await client.loadSarifSummary();
    expect(mockState.lastApp?.callServerTool).toHaveBeenCalledTimes(6);

    // Capability modes
    expect(client.canSendFocusToChat()).toBe(true);
    expect(await client.sendFocusToChat('focus text', 'symA')).toContain('adjuntado');
    expect(mockState.lastApp?.updateModelContext).toHaveBeenCalledTimes(1);

    mockState.capabilities = { updateModelContext: false, message: true };
    expect(client.canSendFocusToChat()).toBe(true);
    expect(await client.sendFocusToChat('focus text', 'symB')).toContain('enviado');
    expect(mockState.lastApp?.sendMessage).toHaveBeenCalledTimes(1);

    mockState.capabilities = { updateModelContext: false, message: false };
    expect(client.canSendFocusToChat()).toBe(false);
    expect(await client.sendFocusToChat('focus text', 'symC')).toContain('no dispone');

    // REQ-003: isError:true propagates redacted error message (never leaking raw Bearer/ghp tokens)
    mockState.lastApp?.callServerTool.mockResolvedValueOnce({
      isError: true,
      content: [
        { type: 'text', text: 'SEC-PATH-01 denied Bearer superSecret123456789' },
        { type: 'image' },
      ],
    });
    await expect(client.loadWorkspaceState()).rejects.toThrow(
      'SEC-PATH-01 denied Bearer [REDACTED_SECRET]'
    );

    // isError:true with empty content falls back cleanly
    mockState.lastApp?.callServerTool.mockResolvedValueOnce({ isError: true, content: 'invalid' });
    await expect(client.loadWorkspaceState()).rejects.toThrow('isError=true');

    // Non-object or missing structuredContent throws clean error
    mockState.lastApp?.callServerTool.mockResolvedValueOnce(null);
    await expect(client.loadWorkspaceState()).rejects.toThrow('structuredContent');

    mockState.lastApp?.callServerTool.mockResolvedValueOnce({ content: [] });
    await expect(client.loadWorkspaceState()).rejects.toThrow('structuredContent');
  });

  it('falls back cleanly to standalone client when connect() fails or host context is absent', async () => {
    simulateIframe(true);
    mockState.shouldFailConnect = true;
    const client = await connectStudioClient({ onHostTheme: vi.fn(), onOpenContext: vi.fn() });
    expect(client.runtimeMode).toBe('standalone');

    mockState.shouldFailConnect = false;
    mockState.toolResponses = null;
    mockState.hostContext = undefined;
    const clientNoCtx = await connectStudioClient({
      onHostTheme: vi.fn(),
      onOpenContext: vi.fn(),
    });
    expect(clientNoCtx.runtimeMode).toBe('mcp');
  });

  it('respects window.__QA11X_STANDALONE_SNAPSHOT__ and handles standalone N-hop & pagination filters', async () => {
    simulateIframe(true);
    const snap = createDefaultStandaloneSnapshot();
    window.__QA11X_STANDALONE_SNAPSHOT__ = snap;

    const snapWrap = mount(StudioApp);
    await flushPromises();
    expect(snapWrap.find('#panel-gates').exists()).toBe(true);

    const client = await connectStudioClient({ onHostTheme: vi.fn(), onOpenContext: vi.fn() });
    expect(client.runtimeMode).toBe('standalone');
    const wsList = await client.listWorkspaces();
    expect(wsList.workspaces).toHaveLength(1);

    const emptyAst = await client.loadAstGraph({ query: 'nonexistent-xyz' });
    expect(emptyAst.nodes).toEqual([]);
    expect(emptyAst.selectedNodeId).toBeNull();
    expect(emptyAst.incomingCallers).toEqual([]);

    const twoHopAst = await client.loadAstGraph({
      selectedNodeId: snap.ast.nodes[0]?.id,
      hopDepth: 2,
      page: 1,
      pageSize: 3,
    });
    expect(twoHopAst.hopDepth).toBe(2);
    expect(twoHopAst.totalPages).toBe(2);
    expect(twoHopAst.outgoingImpactIds).toContain('fn:security:isPathContained');

    const nanHopAst = await client.loadAstGraph({ hopDepth: Number.NaN });
    expect(nanHopAst.hopDepth).toBe(1);

    const standaloneDirect = createStandaloneStudioClient(snap);
    const pagedSarif = await standaloneDirect.loadSarifSummary({ page: 2, pageSize: 2 });
    expect(pagedSarif.page).toBe(2);
    expect(pagedSarif.findings).toHaveLength(2);
  });

  it('REQ-003 & REQ-004: wires StudioApp workspace switcher, host locale, and redacted bridge error banner in MCP iframe', async () => {
    simulateIframe(true);
    const snap = createDefaultStandaloneSnapshot();
    mockState.toolResponses = {
      app_list_workspaces: {
        defaultWorkspacePath: '/repo/a',
        workspaces: [
          { name: 'repo-a', path: '/repo/a', isDefault: true },
          { name: 'repo-b', path: '/repo/b', isDefault: false },
        ],
      },
      app_load_workspace_state: snap.workspace,
      app_load_ast_graph: snap.ast,
      app_load_session_forensics: snap.forensics,
      app_load_sarif_summary: snap.sarif,
    };
    const wrapper = mount(StudioApp);
    await flushPromises();
    expect(document.documentElement.lang).toBe('en');
    expect(wrapper.find('[data-testid="workspace-selector"]').exists()).toBe(true);

    // Switch workspace read-only via selector
    await wrapper.find('[data-testid="workspace-selector"]').setValue('/repo/b');
    await flushPromises();

    mockState.lastApp?.ontoolinput?.({
      arguments: { workspace_path: '/repo/host', initial_tab: 'forensics' },
    });
    await flushPromises();
    expect(wrapper.find('#panel-forensics').exists()).toBe(true);
    mockState.lastApp?.ontoolinput?.({ arguments: {} });
    await flushPromises();

    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark', locale: 'es' });
    await flushPromises();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.lang).toBe('es');

    // Manual theme override prevents subsequent host theme events from overriding user choice
    await wrapper.find('[data-testid="theme-toggle"]').trigger('click');
    expect(document.documentElement.dataset.theme).toBe('light');
    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark' });
    expect(document.documentElement.dataset.theme).toBe('light');

    // Bridge error surfaces redacted alert banner instead of throwing unhandled rejection
    mockState.lastApp?.callServerTool.mockResolvedValueOnce({
      isError: true,
      content: [{ type: 'text', text: 'SEC-PATH-01 blocked outside root' }],
    });
    await wrapper.find('[data-testid="refresh-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="bridge-error-banner"]').text()).toContain('SEC-PATH-01');
  });
});
