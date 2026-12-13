// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import * as path from 'node:path';
import {
  DEFAULT_AST_MAX_NODES,
  HARD_AST_MAX_NODES,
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

const GRAPH_REL_PATH = 'graphify-out/graph.json';

export interface AstGraphQueryOptions {
  readonly query?: string;
  readonly selectedNodeId?: string;
  readonly maxNodes?: number;
}

interface RawGraphIndex {
  readonly nodes: readonly AstGraphNode[];
  readonly edges: readonly AstGraphEdge[];
  readonly nodeById: ReadonlyMap<string, AstGraphNode>;
  readonly incoming: ReadonlyMap<string, readonly string[]>;
  readonly outgoing: ReadonlyMap<string, readonly string[]>;
}

function clampMaxNodes(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_AST_MAX_NODES;
  }
  return Math.max(1, Math.min(HARD_AST_MAX_NODES, Math.trunc(raw)));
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

function parseRawEdges(rawLinks: unknown): {
  readonly edges: AstGraphEdge[];
  readonly incoming: Map<string, string[]>;
  readonly outgoing: Map<string, string[]>;
} {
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
): { readonly nodes: AstGraphNode[]; readonly nodeById: Map<string, AstGraphNode> } {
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

function buildGraphIndex(rawDoc: Record<string, unknown>): RawGraphIndex {
  const { edges, incoming, outgoing } = parseRawEdges(rawDoc.links ?? rawDoc.edges);
  const rawNodes = Array.isArray(rawDoc.nodes) ? rawDoc.nodes : [];
  const { nodes, nodeById } = collectUniqueNodes(rawNodes, incoming, outgoing);
  return { nodes, edges, nodeById, incoming, outgoing };
}

function matchesQuery(node: AstGraphNode, needle: string): boolean {
  if (!needle) {
    return true;
  }
  const hay = `${node.label} ${node.sourceFile} ${node.id} ${node.kind}`.toLowerCase();
  return hay.includes(needle);
}

function sortByConnectivity(nodes: readonly AstGraphNode[]): AstGraphNode[] {
  return [...nodes].sort((a, b) => {
    const degreeDiff = b.inDegree + b.outDegree - (a.inDegree + a.outDegree);
    return degreeDiff !== 0 ? degreeDiff : a.label.localeCompare(b.label);
  });
}

function appendNodesUpToLimit(
  candidates: readonly AstGraphNode[],
  picked: Map<string, AstGraphNode>,
  maxNodes: number
): void {
  for (const node of candidates) {
    if (picked.size >= maxNodes) {
      break;
    }
    if (!picked.has(node.id)) {
      picked.set(node.id, node);
    }
  }
}

function collectPriorityCluster(selectedId: string, index: RawGraphIndex): AstGraphNode[] {
  const ids = [
    selectedId,
    ...(index.incoming.get(selectedId) ?? []),
    ...(index.outgoing.get(selectedId) ?? []),
  ];
  return resolveAdjacentNodes(ids, index.nodeById);
}

function selectVisibleNodes(
  filtered: readonly AstGraphNode[],
  index: RawGraphIndex,
  selectedNodeId: string | null,
  maxNodes: number
): AstGraphNode[] {
  const picked = new Map<string, AstGraphNode>();
  const allowedIds = new Set(filtered.map((n) => n.id));
  if (selectedNodeId && allowedIds.has(selectedNodeId)) {
    const cluster = collectPriorityCluster(selectedNodeId, index).filter((n) =>
      allowedIds.has(n.id)
    );
    appendNodesUpToLimit(cluster, picked, maxNodes);
  }
  appendNodesUpToLimit(sortByConnectivity(filtered), picked, maxNodes);
  return [...picked.values()];
}

function resolveAdjacentNodes(
  ids: readonly string[] | undefined,
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstGraphNode[] {
  if (!ids) {
    return [];
  }
  const out: AstGraphNode[] = [];
  for (const id of ids) {
    const node = nodeById.get(id);
    if (node) {
      out.push(node);
    }
  }
  return out;
}

function buildEmptyAstPayload(
  workspaceRoot: string,
  mode: WorkspaceMode,
  warnings: readonly string[],
  options: AstGraphQueryOptions
): AstGraphPayload {
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode,
    warnings,
    totalNodes: 0,
    totalEdges: 0,
    truncated: false,
    maxNodes: clampMaxNodes(options.maxNodes),
    query: redactSensitiveText((options.query ?? '').trim()),
    nodes: [],
    edges: [],
    selectedNodeId: null,
    incomingCallers: [],
    outgoingCallees: [],
  };
}

function resolveSelectedId(
  requestedId: string | undefined,
  index: RawGraphIndex,
  filtered: readonly AstGraphNode[]
): string | null {
  if (requestedId && index.nodeById.has(requestedId)) {
    return requestedId;
  }
  return filtered[0]?.id ?? null;
}

function resolveSelectionNeighbors(
  selectedId: string | null,
  index: RawGraphIndex
): { readonly incoming: AstGraphNode[]; readonly outgoing: AstGraphNode[] } {
  if (!selectedId) {
    return { incoming: [], outgoing: [] };
  }
  return {
    incoming: resolveAdjacentNodes(index.incoming.get(selectedId), index.nodeById),
    outgoing: resolveAdjacentNodes(index.outgoing.get(selectedId), index.nodeById),
  };
}

function projectGraphPayload(
  workspaceRoot: string,
  index: RawGraphIndex,
  options: AstGraphQueryOptions
): AstGraphPayload {
  const query = redactSensitiveText((options.query ?? '').trim());
  const maxNodes = clampMaxNodes(options.maxNodes);
  const filtered = index.nodes.filter((n) => matchesQuery(n, query.toLowerCase()));
  const selectedId = resolveSelectedId(options.selectedNodeId, index, filtered);
  const visibleNodes = selectVisibleNodes(filtered, index, selectedId, maxNodes);
  const visibleSet = new Set(visibleNodes.map((n) => n.id));
  const neighbors = resolveSelectionNeighbors(selectedId, index);
  return {
    workspaceName: redactSensitiveText(path.basename(workspaceRoot) || 'workspace'),
    mode: index.nodes.length > 0 ? 'nominal' : 'virgin',
    warnings: [],
    totalNodes: index.nodes.length,
    totalEdges: index.edges.length,
    truncated: filtered.length > visibleNodes.length,
    maxNodes,
    query,
    nodes: visibleNodes,
    edges: index.edges.filter((e) => visibleSet.has(e.source) && visibleSet.has(e.target)),
    selectedNodeId: selectedId,
    incomingCallers: neighbors.incoming,
    outgoingCallees: neighbors.outgoing,
  };
}

function buildReadErrorAstPayload(
  workspaceRoot: string,
  reason: string,
  message: string,
  options: AstGraphQueryOptions
): AstGraphPayload {
  const isMissing = reason === 'missing';
  const warnings = isMissing ? [] : [`${GRAPH_REL_PATH}: ${message}`];
  return buildEmptyAstPayload(workspaceRoot, isMissing ? 'virgin' : 'degraded', warnings, options);
}

export function loadAstGraph(
  workspaceRoot: string,
  options: AstGraphQueryOptions = {}
): AstGraphPayload {
  const fileRes = readContainedTextFile(workspaceRoot, GRAPH_REL_PATH);
  if (!fileRes.ok) {
    return buildReadErrorAstPayload(workspaceRoot, fileRes.reason, fileRes.message, options);
  }
  const parsed = parseJsonSafe(fileRes.content);
  if (!parsed.ok || !isPlainRecord(parsed.value)) {
    return buildEmptyAstPayload(
      workspaceRoot,
      'degraded',
      [`${GRAPH_REL_PATH}: Invalid AST graph JSON.`],
      options
    );
  }
  return projectGraphPayload(workspaceRoot, buildGraphIndex(parsed.value), options);
}
