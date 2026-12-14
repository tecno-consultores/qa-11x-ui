// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as path from 'node:path';
import {
  DEFAULT_AST_HOP_DEPTH,
  DEFAULT_AST_MAX_NODES,
  HARD_AST_MAX_NODES,
  MAX_AST_HOP_DEPTH,
  type AstBoundaryViolation,
  type AstGraphEdge,
  type AstGraphNode,
  type AstGraphPayload,
  type WorkspaceMode,
} from '../../shared/contracts.js';
import {
  isPlainRecord,
  parseJsonSafe,
  readContainedTextFile,
  readNumberField,
  readStringField,
  redactSensitiveText,
} from '../security.js';
import {
  collectNHopIds,
  detectGraphCycles,
  evaluateBoundaryRules,
  extractBoundaryRuleSets,
  type CycleAnalysisResult,
  type GraphAdjacency,
} from './astAnalysis.js';
import { BoundedFileCache, computeFilesSignature } from './readerCache.js';

const GRAPH_REL_PATH = 'graphify-out/graph.json';
const BOUNDARIES_REL_PATH = '.agents/boundaries.json';

export interface AstGraphQueryOptions {
  readonly query?: string;
  readonly selectedNodeId?: string;
  readonly maxNodes?: number;
  readonly page?: number;
  readonly pageSize?: number;
  readonly hopDepth?: number;
}

interface CachedAstData {
  readonly mode: WorkspaceMode;
  readonly warnings: readonly string[];
  readonly index: GraphAdjacency | null;
  readonly cycles: CycleAnalysisResult;
  readonly boundaryViolations: readonly AstBoundaryViolation[];
  readonly hasBoundariesConfig: boolean;
}

const astReaderCache = new BoundedFileCache<CachedAstData>();

function clampPageSize(options: AstGraphQueryOptions): number {
  const raw = options.pageSize ?? options.maxNodes;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_AST_MAX_NODES;
  }
  return Math.max(1, Math.min(HARD_AST_MAX_NODES, Math.trunc(raw)));
}

function clampHopDepth(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_AST_HOP_DEPTH;
  }
  return Math.max(1, Math.min(MAX_AST_HOP_DEPTH, Math.trunc(raw)));
}

function clampPage(raw: number | undefined, totalPages: number): number {
  const parsed = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(1, Math.trunc(raw)) : 1;
  return Math.min(parsed, totalPages);
}

function extractEndpointId(raw: unknown): string {
  if (typeof raw === 'string') {
    return redactSensitiveText(raw.trim());
  }
  return isPlainRecord(raw) ? readStringField(raw, 'id', '') : '';
}

function appendAdjacency(map: Map<string, string[]>, key: string, value: string): void {
  const existing = map.get(key);
  if (!existing) {
    map.set(key, [value]);
    return;
  }
  if (!existing.includes(value)) {
    existing.push(value);
  }
}

function parseSingleEdge(item: unknown): AstGraphEdge | null {
  if (!isPlainRecord(item)) {
    return null;
  }
  const source = extractEndpointId(item.source);
  const target = extractEndpointId(item.target);
  if (!source || !target) {
    return null;
  }
  const relation = readStringField(item, 'relation', readStringField(item, 'type', 'calls'));
  return { source, target, relation };
}

interface ParsedRawEdges {
  readonly edges: AstGraphEdge[];
  readonly incoming: Map<string, string[]>;
  readonly outgoing: Map<string, string[]>;
}

interface UniqueNodesResult {
  readonly nodes: AstGraphNode[];
  readonly nodeById: Map<string, AstGraphNode>;
}

interface BoundariesOutcome {
  readonly hasBoundariesConfig: boolean;
  readonly boundaryViolations: AstBoundaryViolation[];
}

type GraphRecordResult =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false; readonly warning: string };

function parseRawEdges(rawLinks: unknown): ParsedRawEdges {
  const edges: AstGraphEdge[] = [];
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  const items = Array.isArray(rawLinks) ? rawLinks : [];
  for (const item of items) {
    const edge = parseSingleEdge(item);
    if (!edge) {
      continue;
    }
    edges.push(edge);
    appendAdjacency(outgoing, edge.source, edge.target);
    appendAdjacency(incoming, edge.target, edge.source);
  }
  return { edges, incoming, outgoing };
}

function parseRawNode(
  rawItem: unknown,
  incoming: ReadonlyMap<string, readonly string[]>,
  outgoing: ReadonlyMap<string, readonly string[]>
): AstGraphNode | null {
  if (!isPlainRecord(rawItem)) {
    return null;
  }
  const id = readStringField(rawItem, 'id', '');
  if (!id) {
    return null;
  }
  const sourceFile = readStringField(rawItem, 'source_file', readStringField(rawItem, 'file', ''));
  return {
    id,
    label: readStringField(rawItem, 'label', readStringField(rawItem, 'name', id)),
    sourceFile,
    sourceLocation: readStringField(rawItem, 'source_location', sourceFile),
    kind: readStringField(rawItem, 'kind', readStringField(rawItem, 'type', 'symbol')),
    community: readNumberField(rawItem, 'community', 0),
    inDegree: (incoming.get(id) ?? []).length,
    outDegree: (outgoing.get(id) ?? []).length,
  };
}

function collectUniqueNodes(
  rawNodes: readonly unknown[],
  incoming: ReadonlyMap<string, readonly string[]>,
  outgoing: ReadonlyMap<string, readonly string[]>
): UniqueNodesResult {
  const nodes: AstGraphNode[] = [];
  const nodeById = new Map<string, AstGraphNode>();
  for (const item of rawNodes) {
    const parsed = parseRawNode(item, incoming, outgoing);
    if (parsed && !nodeById.has(parsed.id)) {
      nodeById.set(parsed.id, parsed);
      nodes.push(parsed);
    }
  }
  return { nodes, nodeById };
}

function buildGraphIndex(rawDoc: Record<string, unknown>): GraphAdjacency {
  const { edges, incoming, outgoing } = parseRawEdges(rawDoc.links ?? rawDoc.edges);
  const rawNodes = Array.isArray(rawDoc.nodes) ? rawDoc.nodes : [];
  const { nodes, nodeById } = collectUniqueNodes(rawNodes, incoming, outgoing);
  return { nodes, edges, nodeById, incoming, outgoing };
}

function loadBoundariesForGraph(
  workspaceRoot: string,
  index: GraphAdjacency,
  warnings: string[]
): BoundariesOutcome {
  const res = readContainedTextFile(workspaceRoot, BOUNDARIES_REL_PATH);
  if (!res.ok) {
    if (res.reason !== 'missing') {
      warnings.push(`${BOUNDARIES_REL_PATH}: ${res.message}`);
    }
    return { hasBoundariesConfig: res.reason !== 'missing', boundaryViolations: [] };
  }
  const parsed = parseJsonSafe(res.content);
  if (!parsed.ok) {
    warnings.push(`${BOUNDARIES_REL_PATH}: ${parsed.message}`);
    return { hasBoundariesConfig: true, boundaryViolations: [] };
  }
  const extracted = extractBoundaryRuleSets(parsed.value);
  if (!extracted.ok) {
    warnings.push(`${BOUNDARIES_REL_PATH}: ${extracted.message}`);
    return { hasBoundariesConfig: true, boundaryViolations: [] };
  }
  return {
    hasBoundariesConfig: true,
    boundaryViolations: evaluateBoundaryRules(extracted.rules, index),
  };
}

function buildEmptyCachedAst(mode: WorkspaceMode, warnings: readonly string[]): CachedAstData {
  return {
    mode,
    warnings,
    index: null,
    cycles: { cycleNodeIds: [], cycleEdges: [] },
    boundaryViolations: [],
    hasBoundariesConfig: false,
  };
}

function resolveLoadedAstMode(warningsCount: number, nodesCount: number): WorkspaceMode {
  if (warningsCount > 0) {
    return 'degraded';
  }
  return nodesCount > 0 ? 'nominal' : 'virgin';
}

function buildReadFailureAst(reason: string, message: string): CachedAstData {
  if (reason === 'missing') {
    return buildEmptyCachedAst('virgin', []);
  }
  return buildEmptyCachedAst('degraded', [`${GRAPH_REL_PATH}: ${message}`]);
}

function parseGraphRecordOrWarn(content: string): GraphRecordResult {
  const parsed = parseJsonSafe(content);
  if (!parsed.ok) {
    return { ok: false, warning: `${GRAPH_REL_PATH}: ${parsed.message}` };
  }
  if (!isPlainRecord(parsed.value)) {
    return { ok: false, warning: `${GRAPH_REL_PATH}: Invalid AST graph JSON.` };
  }
  return { ok: true, value: parsed.value };
}

function loadUncachedAstData(workspaceRoot: string): CachedAstData {
  const fileRes = readContainedTextFile(workspaceRoot, GRAPH_REL_PATH);
  if (!fileRes.ok) {
    return buildReadFailureAst(fileRes.reason, fileRes.message);
  }
  const graphDoc = parseGraphRecordOrWarn(fileRes.content);
  if (!graphDoc.ok) {
    return buildEmptyCachedAst('degraded', [graphDoc.warning]);
  }
  const index = buildGraphIndex(graphDoc.value);
  const warnings: string[] = [];
  const boundaries = loadBoundariesForGraph(workspaceRoot, index, warnings);
  return {
    mode: resolveLoadedAstMode(warnings.length, index.nodes.length),
    warnings,
    index,
    cycles: detectGraphCycles(index),
    boundaryViolations: boundaries.boundaryViolations,
    hasBoundariesConfig: boundaries.hasBoundariesConfig,
  };
}

function loadCachedAstData(workspaceRoot: string): CachedAstData {
  const sig = computeFilesSignature(workspaceRoot, [GRAPH_REL_PATH, BOUNDARIES_REL_PATH]);
  const hit = astReaderCache.get(workspaceRoot, sig);
  if (hit) {
    return hit;
  }
  const fresh = loadUncachedAstData(workspaceRoot);
  astReaderCache.set(workspaceRoot, sig, fresh);
  return fresh;
}

function matchesQuery(node: AstGraphNode, needle: string): boolean {
  if (!needle) {
    return true;
  }
  const hay = `${node.label} ${node.sourceFile} ${node.id} ${node.kind}`.toLowerCase();
  return hay.includes(needle);
}

function sortByClusterAndConnectivity(nodes: readonly AstGraphNode[]): AstGraphNode[] {
  return [...nodes].sort((a, b) => {
    const commDiff = a.community - b.community;
    if (commDiff !== 0) {
      return commDiff;
    }
    const degreeDiff = b.inDegree + b.outDegree - (a.inDegree + a.outDegree);
    return degreeDiff !== 0 ? degreeDiff : a.label.localeCompare(b.label);
  });
}

function resolveAdjacentNodes(
  ids: readonly string[],
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstGraphNode[] {
  const out: AstGraphNode[] = [];
  for (const id of ids) {
    const node = nodeById.get(id);
    if (node) {
      out.push(node);
    }
  }
  return out;
}

function appendNodesToOrderedMap(
  ordered: Map<string, AstGraphNode>,
  nodes: readonly AstGraphNode[],
  allowedIds?: ReadonlySet<string>
): void {
  for (const node of nodes) {
    if (!ordered.has(node.id) && (!allowedIds || allowedIds.has(node.id))) {
      ordered.set(node.id, node);
    }
  }
}

function orderFilteredNodesForPagination(
  filtered: readonly AstGraphNode[],
  selectedNodeId: string | null,
  impactIds: readonly string[],
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstGraphNode[] {
  const ordered = new Map<string, AstGraphNode>();
  const allowedIds = new Set(filtered.map((n) => n.id));
  if (selectedNodeId && allowedIds.has(selectedNodeId)) {
    const priority = resolveAdjacentNodes([selectedNodeId, ...impactIds], nodeById);
    appendNodesToOrderedMap(ordered, priority, allowedIds);
  }
  appendNodesToOrderedMap(ordered, sortByClusterAndConnectivity(filtered));
  return [...ordered.values()];
}

function buildEmptyAstPayload(
  workspaceRoot: string,
  cached: CachedAstData,
  options: AstGraphQueryOptions
): AstGraphPayload {
  const pageSize = clampPageSize(options);
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: cached.mode,
    warnings: cached.warnings,
    totalNodes: 0,
    totalEdges: 0,
    truncated: false,
    maxNodes: pageSize,
    page: 1,
    pageSize,
    totalPages: 1,
    hopDepth: clampHopDepth(options.hopDepth),
    query: redactSensitiveText((options.query ?? '').trim()),
    nodes: [],
    edges: [],
    selectedNodeId: null,
    incomingCallers: [],
    outgoingCallees: [],
    incomingImpactIds: [],
    outgoingImpactIds: [],
    cycleNodeIds: [],
    cycleEdges: [],
    boundaryViolations: [],
    hasBoundariesConfig: cached.hasBoundariesConfig,
  };
}

function resolveSelectedId(
  requestedId: string | undefined,
  index: GraphAdjacency,
  filtered: readonly AstGraphNode[]
): string | null {
  if (requestedId && index.nodeById.has(requestedId)) {
    return requestedId;
  }
  return filtered[0]?.id ?? null;
}

function projectGraphPayload(
  workspaceRoot: string,
  cached: CachedAstData,
  index: GraphAdjacency,
  options: AstGraphQueryOptions
): AstGraphPayload {
  const query = redactSensitiveText((options.query ?? '').trim());
  const pageSize = clampPageSize(options);
  const hopDepth = clampHopDepth(options.hopDepth);
  const filtered = index.nodes.filter((n) => matchesQuery(n, query.toLowerCase()));
  const selectedId = resolveSelectedId(options.selectedNodeId, index, filtered);
  const incomingImpactIds = selectedId ? collectNHopIds(selectedId, index.incoming, hopDepth) : [];
  const outgoingImpactIds = selectedId ? collectNHopIds(selectedId, index.outgoing, hopDepth) : [];
  const ordered = orderFilteredNodesForPagination(
    filtered,
    selectedId,
    [...incomingImpactIds, ...outgoingImpactIds],
    index.nodeById
  );
  const totalPages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const safePage = clampPage(options.page, totalPages);
  const start = (safePage - 1) * pageSize;
  const visibleNodes = ordered.slice(start, start + pageSize);
  const visibleSet = new Set(visibleNodes.map((n) => n.id));
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: cached.mode,
    warnings: cached.warnings,
    totalNodes: index.nodes.length,
    totalEdges: index.edges.length,
    truncated: ordered.length > visibleNodes.length,
    maxNodes: pageSize,
    page: safePage,
    pageSize,
    totalPages,
    hopDepth,
    query,
    nodes: visibleNodes,
    edges: index.edges.filter((e) => visibleSet.has(e.source) && visibleSet.has(e.target)),
    selectedNodeId: selectedId,
    incomingCallers: resolveAdjacentNodes(incomingImpactIds, index.nodeById),
    outgoingCallees: resolveAdjacentNodes(outgoingImpactIds, index.nodeById),
    incomingImpactIds,
    outgoingImpactIds,
    cycleNodeIds: cached.cycles.cycleNodeIds,
    cycleEdges: cached.cycles.cycleEdges,
    boundaryViolations: cached.boundaryViolations,
    hasBoundariesConfig: cached.hasBoundariesConfig,
  };
}

export function clearAstReaderCache(): void {
  astReaderCache.clear();
}

export function loadAstGraph(
  workspaceRoot: string,
  options: AstGraphQueryOptions = {}
): AstGraphPayload {
  const cached = loadCachedAstData(workspaceRoot);
  if (!cached.index) {
    return buildEmptyAstPayload(workspaceRoot, cached, options);
  }
  return projectGraphPayload(workspaceRoot, cached, cached.index, options);
}
