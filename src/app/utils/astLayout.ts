// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import type { AstGraphEdge, AstGraphNode } from '../../shared/contracts.js';

export const MIN_AST_ZOOM = 0.35;
export const MAX_AST_ZOOM = 2.5;
export const AST_CARD_WIDTH = 208;
export const AST_CARD_HEIGHT = 54;
export const AST_COL_WIDTH = 228;
export const AST_COL_GAP = 64;
export const AST_ROW_GAP = 16;

export interface PositionedAstNode {
  readonly node: AstGraphNode;
  readonly x: number;
  readonly y: number;
  readonly cx: number;
  readonly cy: number;
  readonly col: number;
}

export interface PositionedAstEdge {
  readonly key: string;
  readonly source: string;
  readonly target: string;
  readonly relation: string;
  readonly pathData: string;
  readonly role: 'incoming' | 'outgoing' | 'default';
}

export interface AstSvgLayout {
  readonly width: number;
  readonly height: number;
  readonly columns: readonly {
    readonly col: number;
    readonly title: string;
    readonly x: number;
    readonly height: number;
  }[];
  readonly nodes: readonly PositionedAstNode[];
  readonly edges: readonly PositionedAstEdge[];
}

export function clampAstZoom(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Number(Math.max(MIN_AST_ZOOM, Math.min(MAX_AST_ZOOM, value)).toFixed(3));
}

export function truncateSvgText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

function buildEdgePath(src: PositionedAstNode, dst: PositionedAstNode): string {
  if (src.x === dst.x) {
    const rightX = src.x + AST_CARD_WIDTH;
    const arc = 42;
    return `M ${rightX} ${src.cy} C ${rightX + arc} ${src.cy}, ${rightX + arc} ${dst.cy}, ${rightX} ${dst.cy}`;
  }
  const dir = dst.x > src.x ? 1 : -1;
  const x1 = src.x + (dir > 0 ? AST_CARD_WIDTH : 0);
  const x2 = dst.x + (dir > 0 ? 0 : AST_CARD_WIDTH);
  const dx = Math.max(36, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${src.cy} C ${x1 + dir * dx} ${src.cy}, ${x2 - dir * dx} ${dst.cy}, ${x2} ${dst.cy}`;
}

function classifyEdgeRole(
  edge: AstGraphEdge,
  selectedId: string | null
): 'incoming' | 'outgoing' | 'default' {
  if (!selectedId) {
    return 'default';
  }
  if (edge.target === selectedId) {
    return 'incoming';
  }
  return edge.source === selectedId ? 'outgoing' : 'default';
}

function groupNodesIntoColumns(nodes: readonly AstGraphNode[]): Map<number, AstGraphNode[]> {
  const buckets = new Map<number, AstGraphNode[]>();
  const rawCommunities = [...new Set(nodes.map((n) => n.community))].sort((a, b) => a - b);
  const maxCols = 4;
  const colByCommunity = new Map<number, number>();
  rawCommunities.forEach((comm, idx) => {
    colByCommunity.set(comm, idx % maxCols);
  });
  for (const node of nodes) {
    const col = colByCommunity.get(node.community) as number;
    const list = buckets.get(col);
    if (list) {
      list.push(node);
    } else {
      buckets.set(col, [node]);
    }
  }
  return buckets;
}

export function computeAstSvgLayout(
  nodes: readonly AstGraphNode[],
  edges: readonly AstGraphEdge[],
  selectedNodeId: string | null
): AstSvgLayout {
  const buckets = groupNodesIntoColumns(nodes);
  const sortedEntries = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
  const positionedNodes: PositionedAstNode[] = [];
  const posById = new Map<string, PositionedAstNode>();
  const columns: {
    readonly col: number;
    readonly title: string;
    readonly x: number;
    readonly height: number;
  }[] = [];
  let maxHeight = 240;

  sortedEntries.forEach(([colIdx, list], visualCol) => {
    const colX = 16 + visualCol * (AST_COL_WIDTH + AST_COL_GAP);
    const colH = Math.max(240, list.length * (AST_CARD_HEIGHT + AST_ROW_GAP) + 60);
    maxHeight = Math.max(maxHeight, colH);
    columns.push({ col: colIdx, title: `Cluster ${colIdx}`, x: colX, height: colH });
    list.forEach((node, rowIdx) => {
      const x = colX + 10;
      const y = 42 + rowIdx * (AST_CARD_HEIGHT + AST_ROW_GAP);
      const positioned: PositionedAstNode = {
        node,
        x,
        y,
        cx: x + AST_CARD_WIDTH / 2,
        cy: y + AST_CARD_HEIGHT / 2,
        col: visualCol,
      };
      positionedNodes.push(positioned);
      posById.set(node.id, positioned);
    });
  });

  const positionedEdges: PositionedAstEdge[] = [];
  edges.forEach((edge, idx) => {
    const src = posById.get(edge.source);
    const dst = posById.get(edge.target);
    if (!src || !dst) {
      return;
    }
    positionedEdges.push({
      key: `${edge.source}->${edge.target}:${idx}`,
      source: edge.source,
      target: edge.target,
      relation: edge.relation,
      pathData: buildEdgePath(src, dst),
      role: classifyEdgeRole(edge, selectedNodeId),
    });
  });

  const colCount = Math.max(1, sortedEntries.length);
  const width = colCount * AST_COL_WIDTH + (colCount - 1) * AST_COL_GAP + 48;
  return {
    width,
    height: maxHeight + 40,
    columns,
    nodes: positionedNodes,
    edges: positionedEdges,
  };
}
