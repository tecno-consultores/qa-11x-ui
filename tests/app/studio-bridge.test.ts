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
    styles: { variables: { '--color-background-primary': '#ffffff' } },
  };
  mockState.capabilities = { updateModelContext: true, message: true };
});

describe('studioBridge.ts — SEP-1865 MCP host lifecycle & standalone fallback', () => {
  it('registers handlers before connect(), applies host context, routes all 4 app_* tools, and gates capabilities', async () => {
    simulateIframe(true);
    const onHostTheme = vi.fn();
    const onOpenContext = vi.fn();

    const client = await connectStudioClient({ onHostTheme, onOpenContext });
    expect(client.runtimeMode).toBe('mcp');
    expect(mockState.callOrder).toEqual(['handlers_registered_before_connect']);
    expect(mockState.applyDocumentTheme).toHaveBeenCalledWith('light');
    expect(mockState.applyHostStyleVariables).toHaveBeenCalledWith({
      '--color-background-primary': '#ffffff',
    });
    expect(onHostTheme).toHaveBeenCalledWith('light');

    // Trigger host callbacks
    mockState.lastApp?.ontoolinput?.({
      arguments: { workspace_path: '/repo/a', initial_tab: 'ast' },
    });
    expect(onOpenContext).toHaveBeenCalledWith({ workspacePath: '/repo/a', initialTab: 'ast' });

    mockState.lastApp?.ontoolinput?.({ arguments: 'not-an-object' });
    mockState.lastApp?.ontoolinput?.({ arguments: { initial_tab: 'invalid' } });
    mockState.lastApp?.ontoolresult?.({ structuredContent: { initialTab: 'sarif' } });
    mockState.lastApp?.ontoolresult?.({ structuredContent: undefined });
    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark', styles: {} });
    expect(onHostTheme).toHaveBeenCalledWith('dark');

    // Route all 4 app-only tools
    await client.loadWorkspaceState('/repo/a');
    await client.loadAstGraph({
      workspacePath: '/repo/a',
      query: 'main',
      selectedNodeId: 'n1',
      maxNodes: 20,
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
    expect(mockState.lastApp?.callServerTool).toHaveBeenCalledTimes(5);

    // Capability mode 1: updateModelContext
    expect(client.canSendFocusToChat()).toBe(true);
    expect(await client.sendFocusToChat('focus text', 'symA')).toContain('adjuntado');
    expect(mockState.lastApp?.updateModelContext).toHaveBeenCalledTimes(1);

    // Capability mode 2: message only
    mockState.capabilities = { updateModelContext: false, message: true };
    expect(client.canSendFocusToChat()).toBe(true);
    expect(await client.sendFocusToChat('focus text', 'symB')).toContain('enviado');
    expect(mockState.lastApp?.sendMessage).toHaveBeenCalledTimes(1);

    // Capability mode 3: global view without conversation
    mockState.capabilities = { updateModelContext: false, message: false };
    expect(client.canSendFocusToChat()).toBe(false);
    expect(await client.sendFocusToChat('focus text', 'symC')).toContain('no dispone');

    // Missing structuredContent throws clean error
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

  it('respects window.__QA11X_STANDALONE_SNAPSHOT__ and handles standalone edge filters', async () => {
    simulateIframe(true);
    const snap = createDefaultStandaloneSnapshot();
    window.__QA11X_STANDALONE_SNAPSHOT__ = snap;

    const client = await connectStudioClient({ onHostTheme: vi.fn(), onOpenContext: vi.fn() });
    expect(client.runtimeMode).toBe('standalone');

    const emptyAst = await client.loadAstGraph({ query: 'nonexistent-xyz' });
    expect(emptyAst.nodes).toEqual([]);
    expect(emptyAst.selectedNodeId).toBeNull();
    expect(emptyAst.incomingCallers).toEqual([]);

    const selectedAst = await client.loadAstGraph({
      selectedNodeId: snap.ast.nodes[2]?.id,
    });
    expect(selectedAst.selectedNodeId).toBe(snap.ast.nodes[2]?.id);

    const standaloneDirect = createStandaloneStudioClient(snap);
    const pagedSarif = await standaloneDirect.loadSarifSummary({ page: 2, pageSize: 2 });
    expect(pagedSarif.page).toBe(2);
    expect(pagedSarif.findings).toHaveLength(2);
  });

  it('wires StudioApp host theme and open context callbacks when mounted inside an MCP iframe', async () => {
    simulateIframe(true);
    const snap = createDefaultStandaloneSnapshot();
    mockState.toolResponses = {
      app_load_workspace_state: snap.workspace,
      app_load_ast_graph: snap.ast,
      app_load_session_forensics: snap.forensics,
      app_load_sarif_summary: snap.sarif,
    };
    const wrapper = mount(StudioApp);
    await flushPromises();
    mockState.lastApp?.ontoolinput?.({
      arguments: { workspace_path: '/repo/host', initial_tab: 'forensics' },
    });
    await flushPromises();
    expect(wrapper.find('#panel-forensics').exists()).toBe(true);
    mockState.lastApp?.ontoolinput?.({ arguments: {} });
    await flushPromises();

    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark' });
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Manual theme override prevents subsequent host theme events from overriding user choice
    await wrapper.find('[data-testid="theme-toggle"]').trigger('click');
    expect(document.documentElement.dataset.theme).toBe('light');
    mockState.lastApp?.onhostcontextchanged?.({ theme: 'dark' });
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
