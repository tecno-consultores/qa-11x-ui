// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';
import type {
  AstGraphEdge,
  AstGraphNode,
  AstGraphPayload,
  SarifFindingItem,
  SarifSeverity,
  SarifSummaryPayload,
  SessionForensicsPayload,
  StudioOpenPayload,
  StudioTab,
  WorkspaceStatePayload,
} from '../../shared/contracts.js';
import {
  createDefaultStandaloneSnapshot,
  type StandaloneStudioSnapshot,
} from './standaloneSnapshot.js';

export type StudioTheme = 'dark' | 'light';

export interface AstLoadParams {
  readonly workspacePath?: string;
  readonly query?: string;
  readonly selectedNodeId?: string;
  readonly maxNodes?: number;
}

export interface SarifLoadParams {
  readonly workspacePath?: string;
  readonly severity?: SarifSeverity;
  readonly query?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface StudioClientCallbacks {
  readonly onHostTheme: (theme: StudioTheme) => void;
  readonly onOpenContext: (payload: Partial<StudioOpenPayload>) => void;
}

export interface StudioClient {
  readonly runtimeMode: 'mcp' | 'standalone';
  readonly canSendFocusToChat: () => boolean;
  readonly loadWorkspaceState: (workspacePath?: string) => Promise<WorkspaceStatePayload>;
  readonly loadAstGraph: (params?: AstLoadParams) => Promise<AstGraphPayload>;
  readonly loadSessionForensics: (
    workspacePath?: string,
    reportPath?: string
  ) => Promise<SessionForensicsPayload>;
  readonly loadSarifSummary: (params?: SarifLoadParams) => Promise<SarifSummaryPayload>;
  readonly sendFocusToChat: (text: string, label: string) => Promise<string>;
}

const VALID_TABS = new Set<string>(['gates', 'ast', 'forensics', 'sarif']);

function isPlainObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTab(raw: unknown): raw is StudioTab {
  return typeof raw === 'string' && VALID_TABS.has(raw);
}

function applyHostTheme(theme: unknown, onHostTheme: (t: StudioTheme) => void): void {
  if (theme === 'dark' || theme === 'light') {
    applyDocumentTheme(theme);
    onHostTheme(theme);
  }
}

function applyHostVisualContext(
  ctx: McpUiHostContext | undefined,
  onHostTheme: (theme: StudioTheme) => void
): void {
  if (!ctx) {
    return;
  }
  applyHostTheme(ctx.theme, onHostTheme);
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function extractStructuredPayload<T>(rawResult: unknown): T {
  if (isPlainObj(rawResult) && isPlainObj(rawResult.structuredContent)) {
    return rawResult.structuredContent as unknown as T;
  }
  throw new Error('MCP tool response did not include structuredContent.');
}

function pickDefinedEntries(
  entries: ReadonlyArray<readonly [string, unknown]>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') {
      out[key] = value;
    }
  }
  return out;
}

function matchesAstNodeQuery(node: AstGraphNode, query: string): boolean {
  if (!query) {
    return true;
  }
  return `${node.label} ${node.sourceFile} ${node.id} ${node.kind}`.toLowerCase().includes(query);
}

function collectRelatedNodes(
  edges: readonly AstGraphEdge[],
  selectedId: string | null,
  nodeById: ReadonlyMap<string, AstGraphNode>,
  direction: 'in' | 'out'
): AstGraphNode[] {
  if (!selectedId) {
    return [];
  }
  const matchedIds = edges
    .filter((e) => (direction === 'in' ? e.target === selectedId : e.source === selectedId))
    .map((e) => (direction === 'in' ? e.source : e.target));
  return matchedIds
    .map((id) => nodeById.get(id))
    .filter((node): node is AstGraphNode => node !== undefined);
}

function resolveSelectedNodeId(
  requestedId: string | undefined,
  visibleIds: ReadonlySet<string>,
  nodes: readonly AstGraphNode[]
): string | null {
  if (requestedId && visibleIds.has(requestedId)) {
    return requestedId;
  }
  return nodes[0]?.id ?? null;
}

function filterStandaloneAst(
  snapshot: StandaloneStudioSnapshot,
  params?: AstLoadParams
): AstGraphPayload {
  const base = snapshot.ast;
  const trimmedQuery = (params?.query ?? '').trim();
  const nodes = base.nodes.filter((n) => matchesAstNodeQuery(n, trimmedQuery.toLowerCase()));
  const visibleIds = new Set(nodes.map((n) => n.id));
  const edges = base.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
  const selectedId = resolveSelectedNodeId(params?.selectedNodeId, visibleIds, nodes);
  const nodeById = new Map(base.nodes.map((n) => [n.id, n]));
  return {
    ...base,
    query: trimmedQuery,
    nodes,
    edges,
    selectedNodeId: selectedId,
    incomingCallers: collectRelatedNodes(base.edges, selectedId, nodeById, 'in'),
    outgoingCallees: collectRelatedNodes(base.edges, selectedId, nodeById, 'out'),
  };
}

function matchesSarifItem(
  item: SarifFindingItem,
  severity: SarifSeverity | undefined,
  query: string
): boolean {
  if (severity && item.severity !== severity) {
    return false;
  }
  if (!query) {
    return true;
  }
  return `${item.ruleId} ${item.file} ${item.engine} ${item.message}`.toLowerCase().includes(query);
}

function slicePaginated<T>(
  items: readonly T[],
  rawPage: number,
  rawSize: number
): {
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly slice: T[];
} {
  const pageSize = Math.max(1, rawSize);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, rawPage), totalPages);
  const start = (page - 1) * pageSize;
  return { page, pageSize, totalPages, slice: items.slice(start, start + pageSize) };
}

function filterStandaloneSarif(
  snapshot: StandaloneStudioSnapshot,
  params?: SarifLoadParams
): SarifSummaryPayload {
  const base = snapshot.sarif;
  const opts = params ?? {};
  const query = (opts.query ?? '').trim().toLowerCase();
  const filtered = base.findings.filter((item) => matchesSarifItem(item, opts.severity, query));
  const paged = slicePaginated(filtered, opts.page ?? 1, opts.pageSize ?? base.pageSize);
  return {
    ...base,
    page: paged.page,
    pageSize: paged.pageSize,
    totalFindings: filtered.length,
    totalPages: paged.totalPages,
    findings: paged.slice,
  };
}

export function createStandaloneStudioClient(
  customSnapshot?: StandaloneStudioSnapshot
): StudioClient {
  const resolveSnapshot = (): StandaloneStudioSnapshot =>
    customSnapshot ??
    (typeof window !== 'undefined' ? window.__QA11X_STANDALONE_SNAPSHOT__ : undefined) ??
    createDefaultStandaloneSnapshot();

  return {
    runtimeMode: 'standalone',
    canSendFocusToChat: () => true,
    loadWorkspaceState: () => Promise.resolve(resolveSnapshot().workspace),
    loadAstGraph: (params) => Promise.resolve(filterStandaloneAst(resolveSnapshot(), params)),
    loadSessionForensics: () => Promise.resolve(resolveSnapshot().forensics),
    loadSarifSummary: (params) => Promise.resolve(filterStandaloneSarif(resolveSnapshot(), params)),
    sendFocusToChat: (_text, label) =>
      Promise.resolve(`Contexto preparado en modo standalone: ${label}`),
  };
}

function buildMcpClientAdapter(app: App): StudioClient {
  const hasContextCap = (): boolean => Boolean(app.getHostCapabilities()?.updateModelContext);
  const hasMessageCap = (): boolean => Boolean(app.getHostCapabilities()?.message);

  const callTool = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const res = await app.callServerTool({ name, arguments: args });
    return extractStructuredPayload<T>(res);
  };

  return {
    runtimeMode: 'mcp',
    canSendFocusToChat: () => hasContextCap() || hasMessageCap(),
    loadWorkspaceState: (workspacePath) =>
      callTool<WorkspaceStatePayload>(
        'app_load_workspace_state',
        pickDefinedEntries([['workspace_path', workspacePath]])
      ),
    loadAstGraph: (params) =>
      callTool<AstGraphPayload>(
        'app_load_ast_graph',
        pickDefinedEntries([
          ['workspace_path', params?.workspacePath],
          ['query', params?.query],
          ['selected_node_id', params?.selectedNodeId],
          ['max_nodes', params?.maxNodes],
        ])
      ),
    loadSessionForensics: (workspacePath, reportPath) =>
      callTool<SessionForensicsPayload>(
        'app_load_session_forensics',
        pickDefinedEntries([
          ['workspace_path', workspacePath],
          ['report_path', reportPath],
        ])
      ),
    loadSarifSummary: (params) => {
      const opts = params ?? {};
      return callTool<SarifSummaryPayload>(
        'app_load_sarif_summary',
        pickDefinedEntries([
          ['workspace_path', opts.workspacePath],
          ['severity', opts.severity],
          ['query', opts.query],
          ['page', opts.page],
          ['page_size', opts.pageSize],
        ])
      );
    },
    sendFocusToChat: async (text, label) => {
      if (hasContextCap()) {
        await app.updateModelContext({ content: [{ type: 'text', text }] });
        return `Foco adjuntado al contexto del chat: ${label}`;
      }
      if (hasMessageCap()) {
        await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
        return `Foco enviado al chat: ${label}`;
      }
      return 'La vista actual no dispone de conversación activa.';
    },
  };
}

function shouldAttemptMcpHostConnect(): boolean {
  if (typeof window === 'undefined' || window.__QA11X_STANDALONE_SNAPSHOT__) {
    return false;
  }
  return window.parent !== window;
}

function extractOpenContextFromArgs(rawArgs: unknown): Partial<StudioOpenPayload> {
  if (!isPlainObj(rawArgs)) {
    return {};
  }
  const result: { workspacePath?: string; initialTab?: StudioTab } = {};
  if (typeof rawArgs.workspace_path === 'string' && rawArgs.workspace_path.length > 0) {
    result.workspacePath = rawArgs.workspace_path;
  }
  if (isValidTab(rawArgs.initial_tab)) {
    result.initialTab = rawArgs.initial_tab;
  }
  return result;
}

export async function connectStudioClient(callbacks: StudioClientCallbacks): Promise<StudioClient> {
  if (!shouldAttemptMcpHostConnect()) {
    return createStandaloneStudioClient();
  }
  const app = new App({ name: 'QA-11X Studio', version: '0.1.0' }, {});

  // SEP-1865: register handlers BEFORE await app.connect() so no host notification is missed
  app.ontoolinput = (params) => {
    callbacks.onOpenContext(extractOpenContextFromArgs(params.arguments));
  };
  app.ontoolresult = (result) => {
    if (isPlainObj(result.structuredContent)) {
      callbacks.onOpenContext(result.structuredContent);
    }
  };
  app.onhostcontextchanged = (ctx) => {
    applyHostVisualContext(ctx, callbacks.onHostTheme);
  };

  try {
    await app.connect();
    applyHostVisualContext(app.getHostContext(), callbacks.onHostTheme);
    return buildMcpClientAdapter(app);
  } catch {
    return createStandaloneStudioClient();
  }
}
