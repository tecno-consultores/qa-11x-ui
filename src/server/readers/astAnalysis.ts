// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Read-only AST graph algorithms: N-hop BFS impact, Tarjan SCC cycle detection & .agents/boundaries.json evaluation.

import type {
  AstBoundaryViolation,
  AstGraphEdge,
  AstGraphNode,
  BoundaryRuleKind,
} from '../../shared/contracts.js';
import { isPlainRecord, readStringField, readStringList } from '../security.js';

const STRUCTURAL_RELATIONS = new Set(['declares', 'method', 'contains', 'defines']);
const TEST_PATH_RE = /(?:^|\/)(?:tests?|__tests__|e2e)\//i;
const VALID_BOUNDARY_KINDS = new Set<string>(['layers', 'independence', 'forbidden']);

export interface GraphAdjacency {
  readonly nodes: readonly AstGraphNode[];
  readonly edges: readonly AstGraphEdge[];
  readonly nodeById: ReadonlyMap<string, AstGraphNode>;
  readonly incoming: ReadonlyMap<string, readonly string[]>;
  readonly outgoing: ReadonlyMap<string, readonly string[]>;
}

export interface CycleAnalysisResult {
  readonly cycleNodeIds: readonly string[];
  readonly cycleEdges: readonly AstGraphEdge[];
}

function expandSingleNodeNeighbors(
  neighbors: readonly string[],
  visited: Set<string>,
  found: string[],
  nextFrontier: string[]
): void {
  for (const neighbor of neighbors) {
    if (!visited.has(neighbor)) {
      visited.add(neighbor);
      found.push(neighbor);
      nextFrontier.push(neighbor);
    }
  }
}

function expandFrontierStep(
  frontier: readonly string[],
  adjacency: ReadonlyMap<string, readonly string[]>,
  visited: Set<string>,
  found: string[]
): string[] {
  const nextFrontier: string[] = [];
  for (const current of frontier) {
    const neighbors = adjacency.get(current);
    if (neighbors) {
      expandSingleNodeNeighbors(neighbors, visited, found, nextFrontier);
    }
  }
  return nextFrontier;
}

export function collectNHopIds(
  startId: string,
  adjacency: ReadonlyMap<string, readonly string[]>,
  hopDepth: number
): string[] {
  const visited = new Set<string>([startId]);
  const found: string[] = [];
  let frontier: string[] = [startId];
  for (let hop = 0; hop < hopDepth && frontier.length > 0; hop += 1) {
    frontier = expandFrontierStep(frontier, adjacency, visited, found);
  }
  return found;
}

interface TarjanState {
  index: number;
  readonly indices: Map<string, number>;
  readonly lowlink: Map<string, number>;
  readonly onStack: Set<string>;
  readonly stack: string[];
  readonly sccs: string[][];
}

function popSccComponent(state: TarjanState, rootId: string): void {
  const component: string[] = [];
  while (state.stack.length > 0) {
    const w = state.stack.pop() as string;
    state.onStack.delete(w);
    component.push(w);
    if (w === rootId) {
      break;
    }
  }
  state.sccs.push(component);
}

function updateLowlinkMin(state: TarjanState, nodeId: string, candidate: number): void {
  const current = state.lowlink.get(nodeId) ?? candidate;
  state.lowlink.set(nodeId, Math.min(current, candidate));
}

function visitTarjanNeighbor(
  v: string,
  w: string,
  outgoing: ReadonlyMap<string, readonly string[]>,
  state: TarjanState
): void {
  if (!state.indices.has(w)) {
    strongConnect(w, outgoing, state);
    updateLowlinkMin(state, v, state.lowlink.get(w) ?? 0);
    return;
  }
  if (state.onStack.has(w)) {
    updateLowlinkMin(state, v, state.indices.get(w) ?? 0);
  }
}

function strongConnect(
  v: string,
  outgoing: ReadonlyMap<string, readonly string[]>,
  state: TarjanState
): void {
  state.indices.set(v, state.index);
  state.lowlink.set(v, state.index);
  state.index += 1;
  state.stack.push(v);
  state.onStack.add(v);
  for (const w of outgoing.get(v) ?? []) {
    visitTarjanNeighbor(v, w, outgoing, state);
  }
  if (state.lowlink.get(v) === state.indices.get(v)) {
    popSccComponent(state, v);
  }
}

function buildSelfLoopSet(edges: readonly AstGraphEdge[]): Set<string> {
  const selfLoops = new Set<string>();
  for (const edge of edges) {
    if (edge.source === edge.target) {
      selfLoops.add(edge.source);
    }
  }
  return selfLoops;
}

function isCyclicComponent(comp: readonly string[], selfLoops: ReadonlySet<string>): boolean {
  if (comp.length > 1) {
    return true;
  }
  return comp.length === 1 && selfLoops.has(comp[0] ?? '');
}

function collectCyclicMaps(
  sccs: readonly (readonly string[])[],
  selfLoops: ReadonlySet<string>
): { readonly sccIdByNode: Map<string, number>; readonly cyclicNodes: Set<string> } {
  const sccIdByNode = new Map<string, number>();
  const cyclicNodes = new Set<string>();
  sccs.forEach((comp, idx) => {
    if (!isCyclicComponent(comp, selfLoops)) {
      return;
    }
    for (const id of comp) {
      sccIdByNode.set(id, idx);
      cyclicNodes.add(id);
    }
  });
  return { sccIdByNode, cyclicNodes };
}

export function detectGraphCycles(graph: GraphAdjacency): CycleAnalysisResult {
  const state: TarjanState = {
    index: 0,
    indices: new Map(),
    lowlink: new Map(),
    onStack: new Set(),
    stack: [],
    sccs: [],
  };
  for (const node of graph.nodes) {
    if (!state.indices.has(node.id)) {
      strongConnect(node.id, graph.outgoing, state);
    }
  }
  const { sccIdByNode, cyclicNodes } = collectCyclicMaps(state.sccs, buildSelfLoopSet(graph.edges));
  const cycleEdges = graph.edges.filter((edge) => {
    const s = sccIdByNode.get(edge.source);
    return s !== undefined && s === sccIdByNode.get(edge.target);
  });
  return {
    cycleNodeIds: [...cyclicNodes].sort((a, b) => a.localeCompare(b)),
    cycleEdges,
  };
}

function trimLeadingSlashes(value: string): string {
  let clean = value;
  while (clean.startsWith('/')) {
    clean = clean.slice(1);
  }
  return clean;
}

function trimTrailingSlashes(value: string): string {
  let clean = value;
  while (clean.endsWith('/')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function normRelPath(raw: string): string {
  let clean = raw.trim().replaceAll('\\', '/');
  while (clean.startsWith('./')) {
    clean = clean.slice(2);
  }
  return trimTrailingSlashes(trimLeadingSlashes(clean));
}

function matchesPrefix(filePath: string, prefix: string): boolean {
  const normFile = normRelPath(filePath);
  const normPref = normRelPath(prefix);
  if (!normFile || !normPref) {
    return false;
  }
  return normFile === normPref || normFile.startsWith(`${normPref}/`);
}

function joinRootPrefix(root: string, item: string): string {
  const cleanRoot = normRelPath(root);
  const cleanItem = normRelPath(item);
  if (!cleanRoot) {
    return cleanItem;
  }
  return cleanItem ? `${cleanRoot}/${cleanItem}` : cleanRoot;
}

interface BoundaryEdgePair {
  readonly srcFile: string;
  readonly tgtFile: string;
  readonly tgtNode: AstGraphNode;
}

function isTestPath(filePath: string): boolean {
  return Boolean(filePath) && TEST_PATH_RE.test(filePath);
}

function isSkippedBoundaryFilePair(srcFile: string, tgtFile: string): boolean {
  return !srcFile || isTestPath(srcFile) || isTestPath(tgtFile);
}

function isDependencyEdgeForBoundary(
  edge: AstGraphEdge,
  nodeById: ReadonlyMap<string, AstGraphNode>
): BoundaryEdgePair | null {
  if (STRUCTURAL_RELATIONS.has(edge.relation)) {
    return null;
  }
  const srcNode = nodeById.get(edge.source);
  const tgtNode = nodeById.get(edge.target);
  if (!srcNode || !tgtNode) {
    return null;
  }
  const srcFile = normRelPath(srcNode.sourceFile);
  const tgtFile = normRelPath(tgtNode.sourceFile);
  return isSkippedBoundaryFilePair(srcFile, tgtFile) ? null : { srcFile, tgtFile, tgtNode };
}

function findLayerIndex(filePath: string, prefixes: readonly string[]): number {
  return prefixes.findIndex((pref) => matchesPrefix(filePath, pref));
}

function isUpwardLayerViolation(li: number, ti: number): boolean {
  return li >= 0 && ti >= 0 && ti < li;
}

function checkLayerEdge(
  edge: AstGraphEdge,
  prefixes: readonly string[],
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstBoundaryViolation | null {
  const pair = isDependencyEdgeForBoundary(edge, nodeById);
  if (!pair || !pair.tgtFile) {
    return null;
  }
  const li = findLayerIndex(pair.srcFile, prefixes);
  const ti = findLayerIndex(pair.tgtFile, prefixes);
  if (!isUpwardLayerViolation(li, ti)) {
    return null;
  }
  const ruleLabel = `${prefixes[li]} -> ${prefixes[ti]}`;
  return {
    kind: 'layers',
    source: edge.source,
    target: edge.target,
    sourceFile: pair.srcFile,
    targetFile: pair.tgtFile,
    ruleLabel,
    message: `Layer boundary violation (${ruleLabel}): ${pair.srcFile} -> ${pair.tgtFile}`,
  };
}

function evaluateLayersRule(
  rule: Record<string, unknown>,
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const root = readStringField(rule, 'root', '');
  const prefixes = readStringList(rule, 'layers').map((layer) => joinRootPrefix(root, layer));
  if (prefixes.length < 2) {
    return [];
  }
  const violations: AstBoundaryViolation[] = [];
  for (const edge of graph.edges) {
    const hit = checkLayerEdge(edge, prefixes, graph.nodeById);
    if (hit) {
      violations.push(hit);
    }
  }
  return violations;
}

interface ModulePrefixEntry {
  readonly mod: string;
  readonly pref: string;
}

interface IndependenceContext {
  readonly modPairs: readonly ModulePrefixEntry[];
  readonly shared: readonly string[];
}

function isSharedOrEmptyTarget(tgtFile: string, shared: readonly string[]): boolean {
  return !tgtFile || shared.some((s) => matchesPrefix(tgtFile, s));
}

function findModuleForFile(
  filePath: string,
  modPairs: readonly ModulePrefixEntry[]
): string | undefined {
  const matched = modPairs.find((m) => matchesPrefix(filePath, m.pref));
  return matched ? matched.mod : undefined;
}

function findDistinctModulePair(
  pair: BoundaryEdgePair,
  modPairs: readonly ModulePrefixEntry[]
): readonly [string, string] | null {
  const srcMod = findModuleForFile(pair.srcFile, modPairs);
  const tgtMod = findModuleForFile(pair.tgtFile, modPairs);
  if (!srcMod || !tgtMod || srcMod === tgtMod) {
    return null;
  }
  return [srcMod, tgtMod];
}

function checkIndependenceEdge(
  edge: AstGraphEdge,
  ctx: IndependenceContext,
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstBoundaryViolation | null {
  const pair = isDependencyEdgeForBoundary(edge, nodeById);
  if (!pair || isSharedOrEmptyTarget(pair.tgtFile, ctx.shared)) {
    return null;
  }
  const mods = findDistinctModulePair(pair, ctx.modPairs);
  if (!mods) {
    return null;
  }
  const ruleLabel = `${mods[0]} X ${mods[1]}`;
  return {
    kind: 'independence',
    source: edge.source,
    target: edge.target,
    sourceFile: pair.srcFile,
    targetFile: pair.tgtFile,
    ruleLabel,
    message: `Independence violation (${ruleLabel}): ${pair.srcFile} -> ${pair.tgtFile}`,
  };
}

function evaluateIndependenceRule(
  rule: Record<string, unknown>,
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const root = readStringField(rule, 'root', '');
  const ctx: IndependenceContext = {
    modPairs: readStringList(rule, 'modules').map((mod) => ({
      mod,
      pref: joinRootPrefix(root, mod),
    })),
    shared: readStringList(rule, 'shared'),
  };
  const violations: AstBoundaryViolation[] = [];
  for (const edge of graph.edges) {
    const hit = checkIndependenceEdge(edge, ctx, graph.nodeById);
    if (hit) {
      violations.push(hit);
    }
  }
  return violations;
}

function matchesBareToken(tgtFile: string, tgtNode: AstGraphNode, forb: string): boolean {
  const idLow = tgtNode.id.toLowerCase();
  const lblLow = tgtNode.label.toLowerCase();
  return idLow === forb || lblLow === forb || tgtFile.toLowerCase().includes(`/${forb}/`);
}

function matchesForbiddenTarget(tgtFile: string, tgtNode: AstGraphNode, forbRaw: string): boolean {
  const forb = normRelPath(forbRaw).toLowerCase();
  if (!forb) {
    return false;
  }
  if (tgtFile && matchesPrefix(tgtFile.toLowerCase(), forb)) {
    return true;
  }
  return !forb.includes('/') && matchesBareToken(tgtFile, tgtNode, forb);
}

function checkForbiddenEdge(
  edge: AstGraphEdge,
  srcPref: string,
  forbiddenList: readonly string[],
  nodeById: ReadonlyMap<string, AstGraphNode>
): AstBoundaryViolation | null {
  const pair = isDependencyEdgeForBoundary(edge, nodeById);
  if (!pair || !matchesPrefix(pair.srcFile, srcPref)) {
    return null;
  }
  const hit = forbiddenList.find((f) => matchesForbiddenTarget(pair.tgtFile, pair.tgtNode, f));
  if (!hit) {
    return null;
  }
  const targetDisplay = pair.tgtFile || pair.tgtNode.label;
  const ruleLabel = `${srcPref} !-> ${hit}`;
  return {
    kind: 'forbidden',
    source: edge.source,
    target: edge.target,
    sourceFile: pair.srcFile,
    targetFile: targetDisplay,
    ruleLabel,
    message: `Forbidden dependency (${ruleLabel}): ${pair.srcFile} -> ${targetDisplay}`,
  };
}

function evaluateSingleForbiddenEntry(
  entry: Record<string, unknown>,
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const srcPref = readStringField(entry, 'source', '');
  const forbiddenList = readStringList(entry, 'forbidden');
  const violations: AstBoundaryViolation[] = [];
  for (const edge of graph.edges) {
    const hit = checkForbiddenEdge(edge, srcPref, forbiddenList, graph.nodeById);
    if (hit) {
      violations.push(hit);
    }
  }
  return violations;
}

function evaluateForbiddenRule(
  rule: Record<string, unknown>,
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const entries = Array.isArray(rule.rules) ? rule.rules : [];
  const violations: AstBoundaryViolation[] = [];
  for (const rawEntry of entries) {
    if (isPlainRecord(rawEntry)) {
      violations.push(...evaluateSingleForbiddenEntry(rawEntry, graph));
    }
  }
  return violations;
}

function isValidBoundaryRuleRecord(item: unknown): item is Record<string, unknown> {
  return (
    isPlainRecord(item) && typeof item.kind === 'string' && VALID_BOUNDARY_KINDS.has(item.kind)
  );
}

function getRawRuleSetsArray(rawDoc: unknown): unknown[] | null {
  if (!isPlainRecord(rawDoc) || !Array.isArray(rawDoc.rules_sets)) {
    return null;
  }
  return rawDoc.rules_sets.length > 0 ? rawDoc.rules_sets : null;
}

export function extractBoundaryRuleSets(
  rawDoc: unknown
):
  | { readonly ok: true; readonly rules: readonly Record<string, unknown>[] }
  | { readonly ok: false; readonly message: string } {
  const rawList = getRawRuleSetsArray(rawDoc);
  if (!rawList) {
    return { ok: false, message: 'boundaries.json must define non-empty rules_sets array.' };
  }
  const rules: Record<string, unknown>[] = [];
  for (const item of rawList) {
    if (!isValidBoundaryRuleRecord(item)) {
      return { ok: false, message: 'boundaries.json contains invalid rule kind.' };
    }
    rules.push(item);
  }
  return { ok: true, rules };
}

function evaluateOneBoundaryRule(
  rule: Record<string, unknown>,
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const kind = readStringField(rule, 'kind', '') as BoundaryRuleKind;
  if (kind === 'layers') {
    return evaluateLayersRule(rule, graph);
  }
  return kind === 'independence'
    ? evaluateIndependenceRule(rule, graph)
    : evaluateForbiddenRule(rule, graph);
}

export function evaluateBoundaryRules(
  rules: readonly Record<string, unknown>[],
  graph: GraphAdjacency
): AstBoundaryViolation[] {
  const seen = new Set<string>();
  const out: AstBoundaryViolation[] = [];
  for (const rule of rules) {
    for (const v of evaluateOneBoundaryRule(rule, graph)) {
      const key = `${v.kind}|${v.source}|${v.target}|${v.ruleLabel}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(v);
      }
    }
  }
  return out;
}
