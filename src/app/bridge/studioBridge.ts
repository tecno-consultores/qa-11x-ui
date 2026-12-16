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
  StudioLocale,
  StudioOpenPayload,
  StudioTab,
  WorkspaceListPayload,
  WorkspaceStatePayload,
} from '../../shared/contracts.js';
import { normalizeStudioLocale } from '../i18n/messages.js';
import {
  createDefaultStandaloneSnapshot,
  type StandaloneStudioSnapshot,
} from './standaloneSnapshot.js';

export type { StandaloneStudioSnapshot };
export type StudioTheme = 'dark' | 'light';

export interface AstLoadParams {
  readonly workspacePath?: string;
  readonly query?: string;
  readonly selectedNodeId?: string;
  readonly maxNodes?: number;
  readonly page?: number;
  readonly pageSize?: number;
  readonly hopDepth?: number;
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
  readonly onHostLocale?: (locale: StudioLocale) => void;
  readonly onOpenContext: (payload: Partial<StudioOpenPayload>) => void;
}

export interface StudioClient {
  readonly runtimeMode: 'mcp' | 'standalone';
  readonly canSendFocusToChat: () => boolean;
  readonly listWorkspaces: () => Promise<WorkspaceListPayload>;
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
const CLIENT_SECRET_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(Bearer|Basic)\s+[a-z0-9._~+/=-]{8,512}/gi, '$1 [REDACTED_SECRET]'],
  [
    /\b(?:(?:ghp|gho|ghu|ghs|ghr|npm)_[A-Za-z0-9]{10,255}|sk-[A-Za-z0-9_-]{10,255})\b/g,
    '[REDACTED_SECRET]',
  ],
];

function isPlainObj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTab(raw: unknown): raw is StudioTab {
  return typeof raw === 'string' && VALID_TABS.has(raw);
}

function redactClientDiagnostic(raw: string): string {
  let clean = raw.trim();
  for (const [pattern, replacement] of CLIENT_SECRET_PATTERNS) {
    clean = clean.replace(pattern, replacement);
  }
  return clean;
}

function readTextBlock(item: unknown): string {
  if (!isPlainObj(item) || typeof item.text !== 'string') {
    return '';
  }
  return item.text.trim();
}

function extractTextFromContent(rawContent: unknown): string {
  if (!Array.isArray(rawContent)) {
    return '';
  }
  const chunks = rawContent.map(readTextBlock).filter((chunk) => chunk.length > 0);
  return redactClientDiagnostic(chunks.join(' | '));
}

function applyHostTheme(theme: unknown, onHostTheme: (t: StudioTheme) => void): void {
  if (theme === 'dark' || theme === 'light') {
    applyDocumentTheme(theme);
    onHostTheme(theme);
  }
}

function applyHostLocale(locale: unknown, onHostLocale?: (loc: StudioLocale) => void): void {
  const normalized = normalizeStudioLocale(locale);
  if (normalized && onHostLocale) {
    onHostLocale(normalized);
  }
}

function applyHostVisualContext(
  ctx: McpUiHostContext | undefined,
  callbacks: StudioClientCallbacks
): void {
  if (!ctx) {
    return;
  }
  applyHostTheme(ctx.theme, callbacks.onHostTheme);
  applyHostLocale((ctx as { locale?: unknown }).locale, callbacks.onHostLocale);
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
}

function throwIfMcpToolError(rawResult: Record<string, unknown>): void {
  if (rawResult.isError !== true) {
    return;
  }
  const detail = extractTextFromContent(rawResult.content);
  throw new Error(detail || 'MCP server tool returned isError=true.');
}

function extractStructuredPayload<T>(rawResult: unknown): T {
  if (!isPlainObj(rawResult)) {
    throw new Error('MCP tool response did not include structuredContent.');
  }
  throwIfMcpToolError(rawResult);
  if (isPlainObj(rawResult.structuredContent)) {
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

function extractMatchingEdgeNeighbor(
  edge: AstGraphEdge,
  anchorId: string,
  direction: 'in' | 'out'
): string | null {
  const anchor = direction === 'in' ? edge.target : edge.source;
  if (anchor !== anchorId) {
    return null;
  }
  return direction === 'in' ? edge.source : edge.target;
}

function collectRelatedIdsOneHop(
  edges: readonly AstGraphEdge[],
  frontier: readonly string[],
  direction: 'in' | 'out',
  visited: Set<string>
): string[] {
  const next: string[] = [];
  for (const id of frontier) {
    for (const edge of edges) {
      const candidate = extractMatchingEdgeNeighbor(edge, id, direction);
      if (candidate && !visited.has(candidate)) {
        visited.add(candidate);
        next.push(candidate);
      }
    }
  }
  return next;
}

function collectStandaloneNHopIds(
  edges: readonly AstGraphEdge[],
  selectedId: string | null,
  direction: 'in' | 'out',
  hopDepth: number
): string[] {
  if (!selectedId) {
    return [];
  }
  const visited = new Set<string>([selectedId]);
  const found: string[] = [];
  let frontier: string[] = [selectedId];
  for (let hop = 0; hop < hopDepth && frontier.length > 0; hop += 1) {
    frontier = collectRelatedIdsOneHop(edges, frontier, direction, visited);
    found.push(...frontier);
  }
  return found;
}

function resolveNodeIds(
  ids: readonly string[],
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstGraphNode[] {
  return ids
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

function clampStandaloneHop(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return 1;
  }
  return Math.max(1, Math.min(4, Math.trunc(raw)));
}

interface ResolvedStandaloneAstQuery {
  readonly query: string;
  readonly hopDepth: number;
  readonly page: number;
  readonly pageSize: number;
}

function resolveStandalonePageSize(opts: AstLoadParams, fallbackSize: number): number {
  const rawSize = opts.pageSize ?? opts.maxNodes ?? fallbackSize;
  return Math.max(1, Math.min(250, rawSize));
}

function resolveStandaloneAstQuery(
  base: AstGraphPayload,
  params?: AstLoadParams
): ResolvedStandaloneAstQuery {
  const opts = params ?? {};
  return {
    query: (opts.query ?? '').trim(),
    hopDepth: clampStandaloneHop(opts.hopDepth ?? base.hopDepth),
    page: opts.page ?? 1,
    pageSize: resolveStandalonePageSize(opts, base.pageSize),
  };
}

function resolveStandaloneTotalPages(
  base: AstGraphPayload,
  pagedTotalPages: number,
  query: string
): number {
  return query ? pagedTotalPages : Math.max(pagedTotalPages, base.totalPages);
}

function isStandaloneAstTruncated(
  base: AstGraphPayload,
  filteredCount: number,
  sliceCount: number,
  query: string
): boolean {
  return filteredCount > sliceCount || (!query && base.truncated);
}

function filterStandaloneAst(
  snapshot: StandaloneStudioSnapshot,
  params?: AstLoadParams
): AstGraphPayload {
  const base = snapshot.ast;
  const resolved = resolveStandaloneAstQuery(base, params);
  const filtered = base.nodes.filter((n) => matchesAstNodeQuery(n, resolved.query.toLowerCase()));
  const paged = slicePaginated(filtered, resolved.page, resolved.pageSize);
  const visibleIds = new Set(paged.slice.map((n) => n.id));
  const edges = base.edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target));
  const selectedId = resolveSelectedNodeId(params?.selectedNodeId, visibleIds, paged.slice);
  const nodeById = new Map(base.nodes.map((n) => [n.id, n]));
  const inIds = collectStandaloneNHopIds(base.edges, selectedId, 'in', resolved.hopDepth);
  const outIds = collectStandaloneNHopIds(base.edges, selectedId, 'out', resolved.hopDepth);
  return {
    ...base,
    query: resolved.query,
    page: paged.page,
    pageSize: paged.pageSize,
    totalPages: resolveStandaloneTotalPages(base, paged.totalPages, resolved.query),
    maxNodes: paged.pageSize,
    truncated: isStandaloneAstTruncated(base, filtered.length, paged.slice.length, resolved.query),
    hopDepth: resolved.hopDepth,
    nodes: paged.slice,
    edges,
    selectedNodeId: selectedId,
    incomingCallers: resolveNodeIds(inIds, nodeById),
    outgoingCallees: resolveNodeIds(outIds, nodeById),
    incomingImpactIds: inIds,
    outgoingImpactIds: outIds,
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
    listWorkspaces: () => {
      const ws = resolveSnapshot().workspace;
      return Promise.resolve({
        defaultWorkspacePath: ws.workspacePath,
        workspaces: [{ name: ws.workspaceName, path: ws.workspacePath, isDefault: true }],
      });
    },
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
    listWorkspaces: () => callTool<WorkspaceListPayload>('app_list_workspaces', {}),
    loadWorkspaceState: (workspacePath) =>
      callTool<WorkspaceStatePayload>(
        'app_load_workspace_state',
        pickDefinedEntries([['workspace_path', workspacePath]])
      ),
    loadAstGraph: (params) => {
      const opts = params ?? {};
      return callTool<AstGraphPayload>(
        'app_load_ast_graph',
        pickDefinedEntries([
          ['workspace_path', opts.workspacePath],
          ['query', opts.query],
          ['selected_node_id', opts.selectedNodeId],
          ['max_nodes', opts.maxNodes],
          ['page', opts.page],
          ['page_size', opts.pageSize],
          ['hop_depth', opts.hopDepth],
        ])
      );
    },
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
  const app = new App({ name: 'QA-11X Studio', version: '1.1.0' }, {});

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
    applyHostVisualContext(ctx, callbacks);
  };

  try {
    await app.connect();
    applyHostVisualContext(app.getHostContext(), callbacks);
    return buildMcpClientAdapter(app);
  } catch {
    return createStandaloneStudioClient();
  }
}
