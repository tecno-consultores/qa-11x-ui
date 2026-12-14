<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AstGraphNode, AstGraphPayload, StudioLocale } from '../../shared/contracts.js';
import { getStudioMessages } from '../i18n/messages.js';
import {
  AST_CARD_HEIGHT,
  AST_CARD_WIDTH,
  AST_COL_WIDTH,
  clampAstZoom,
  computeAstSvgLayout,
  edgePairKey,
  truncateSvgText,
  type AstEdgeRole,
} from '../utils/astLayout.js';

const props = defineProps<{
  graph: AstGraphPayload;
  canSendFocus: boolean;
  locale?: StudioLocale;
}>();

const emit = defineEmits<{
  (e: 'search', query: string): void;
  (e: 'select', nodeId: string): void;
  (e: 'page-change', page: number): void;
  (e: 'hop-change', hopDepth: number): void;
  (e: 'send-focus', payload: { text: string; label: string }): void;
}>();

const HOP_OPTIONS = [1, 2, 3, 4] as const;

const EDGE_STROKE_BY_ROLE: Readonly<Record<AstEdgeRole, string>> = {
  incoming: 'var(--ast-edge-in)',
  outgoing: 'var(--ast-edge-out)',
  cycle: 'var(--ast-edge-cycle)',
  violation: 'var(--ast-edge-violation)',
  default: 'var(--ast-edge-default)',
};

const msg = computed(() => getStudioMessages(props.locale ?? 'es'));
const searchInput = ref(props.graph.query);
const zoom = ref(1);
const focusFeedback = ref('');

watch(
  () => props.graph.query,
  (next) => {
    if (next !== searchInput.value) {
      searchInput.value = next;
    }
  }
);

const incomingIdSet = computed(() => new Set(props.graph.incomingImpactIds));
const outgoingIdSet = computed(() => new Set(props.graph.outgoingImpactIds));
const cycleIdSet = computed(() => new Set(props.graph.cycleNodeIds));

const cycleEdgeKeySet = computed(
  () => new Set(props.graph.cycleEdges.map((edge) => edgePairKey(edge.source, edge.target)))
);

const violationEdgeKeySet = computed(
  () => new Set(props.graph.boundaryViolations.map((v) => edgePairKey(v.source, v.target)))
);

const layout = computed(() =>
  computeAstSvgLayout(props.graph.nodes, props.graph.edges, props.graph.selectedNodeId, {
    incomingIds: incomingIdSet.value,
    outgoingIds: outgoingIdSet.value,
    cycleEdgeKeys: cycleEdgeKeySet.value,
    violationEdgeKeys: violationEdgeKeySet.value,
  })
);

const svgViewBox = computed(() => `0 0 ${layout.value.width} ${layout.value.height}`);
const zoomPctLabel = computed(() => `${Math.round(zoom.value * 100)}%`);

const selectedNode = computed<AstGraphNode | null>(() => {
  const id = props.graph.selectedNodeId;
  if (!id) {
    return null;
  }
  return props.graph.nodes.find((n) => n.id === id) ?? null;
});

function nodeFillVar(nodeId: string): string {
  if (nodeId === props.graph.selectedNodeId) {
    return 'var(--ast-node-selected-bg)';
  }
  if (incomingIdSet.value.has(nodeId)) {
    return 'var(--ast-node-in-bg)';
  }
  return outgoingIdSet.value.has(nodeId) ? 'var(--ast-node-out-bg)' : 'var(--ast-node-bg)';
}

function nodeStrokeVar(nodeId: string): string {
  if (nodeId === props.graph.selectedNodeId) {
    return 'var(--ast-node-selected-border)';
  }
  if (cycleIdSet.value.has(nodeId)) {
    return 'var(--ast-node-cycle-border)';
  }
  if (incomingIdSet.value.has(nodeId)) {
    return 'var(--ast-node-in-border)';
  }
  return outgoingIdSet.value.has(nodeId) ? 'var(--ast-node-out-border)' : 'var(--ast-node-border)';
}

function edgeStrokeVar(role: AstEdgeRole): string {
  return EDGE_STROKE_BY_ROLE[role];
}

function nodeAriaLabel(node: AstGraphNode): string {
  return `${node.label} (${node.kind}) · ${node.sourceFile || node.id}`;
}

function zoomIn(): void {
  zoom.value = clampAstZoom(zoom.value * 1.18);
}

function zoomOut(): void {
  zoom.value = clampAstZoom(zoom.value / 1.18);
}

function zoomReset(): void {
  zoom.value = 1;
}

const IGNORED_KEY_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function handleCanvasKeydown(ev: KeyboardEvent): void {
  const tag = (ev.target as HTMLElement | null)?.tagName ?? '';
  if (IGNORED_KEY_TAGS.has(tag)) {
    return;
  }
  const keyActions: Readonly<Record<string, (() => void) | undefined>> = {
    '+': zoomIn,
    '=': zoomIn,
    '-': zoomOut,
    '0': zoomReset,
  };
  const action = keyActions[ev.key];
  if (!action) {
    return;
  }
  ev.preventDefault();
  action();
}

function onSearchInput(ev: Event): void {
  const val = (ev.target as HTMLInputElement).value;
  searchInput.value = val;
  emit('search', val);
}

function onHopChange(ev: Event): void {
  const nextHop = Number((ev.target as HTMLSelectElement).value);
  emit('hop-change', Number.isFinite(nextHop) && nextHop >= 1 ? nextHop : 1);
}

function goPrevPage(): void {
  emit('page-change', Math.max(1, props.graph.page - 1));
}

function goNextPage(): void {
  emit('page-change', Math.min(props.graph.totalPages, props.graph.page + 1));
}

function selectSymbol(nodeId: string): void {
  focusFeedback.value = '';
  emit('select', nodeId);
}

function buildFocusContextMessage(node: AstGraphNode): string {
  const callers = props.graph.incomingCallers.map((n) => n.label).join(', ') || msg.value.noneWord;
  const callees = props.graph.outgoingCallees.map((n) => n.label).join(', ') || msg.value.noneWord;
  return [
    `[QA-11X AST Focus] Symbol: ${node.label} (${node.kind})`,
    `Location: ${node.sourceLocation || node.sourceFile || node.id}`,
    `Hops: ${props.graph.hopDepth}`,
    `Incoming callers (${props.graph.incomingCallers.length}): ${callers}`,
    `Outgoing callees (${props.graph.outgoingCallees.length}): ${callees}`,
  ].join('\n');
}

function handleSendFocus(node: AstGraphNode): void {
  const text = buildFocusContextMessage(node);
  emit('send-focus', { text, label: node.label });
  focusFeedback.value = `${msg.value.astFocusRequested} ${node.label}`;
}
</script>

<template>
  <section class="panel-stack" :aria-label="msg.astSectionAria" @keydown="handleCanvasKeydown">
    <div v-if="graph.warnings.length > 0" class="alert-banner" role="alert">
      <strong>{{ msg.astWarningsTitle }}</strong>
      <ul>
        <li v-for="(warn, idx) in graph.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="card">
      <div class="toolbar">
        <label class="field-label" for="ast-search">
          {{ msg.astSearchLabel }}
          <input
            id="ast-search"
            :value="searchInput"
            type="search"
            class="input-control"
            :placeholder="msg.astSearchPlaceholder"
            @input="onSearchInput"
          />
        </label>

        <label class="field-label" for="ast-hop-select">
          {{ msg.astHopLabel }}
          <select
            id="ast-hop-select"
            class="select-control"
            :value="graph.hopDepth"
            @change="onHopChange"
          >
            <option v-for="hop in HOP_OPTIONS" :key="hop" :value="hop">{{ hop }}-hop</option>
          </select>
        </label>

        <div class="toolbar" role="group" :aria-label="msg.astZoomAria">
          <button
            id="ast-zoom-out"
            type="button"
            class="btn"
            :aria-label="msg.astZoomOutAria"
            @click="zoomOut"
          >
            −
          </button>
          <span id="ast-zoom-readout" class="badge num">{{ zoomPctLabel }}</span>
          <button
            id="ast-zoom-in"
            type="button"
            class="btn"
            :aria-label="msg.astZoomInAria"
            @click="zoomIn"
          >
            +
          </button>
          <button id="ast-zoom-reset" type="button" class="btn" @click="zoomReset">Reset</button>
        </div>

        <span class="kpi-meta num">
          {{ graph.nodes.length }}/{{ graph.totalNodes }} {{ msg.astNodesUnit }} ·
          {{ graph.edges.length }} {{ msg.astEdgesUnit }}
          <span v-if="graph.truncated"> ({{ msg.astTruncatedPrefix }} {{ graph.maxNodes }})</span>
        </span>
      </div>

      <div v-if="graph.totalPages > 1" class="pagination-bar" data-testid="ast-pagination">
        <span class="num">
          {{ msg.astPageLabel }} {{ graph.page }} {{ msg.pageOfWord }} {{ graph.totalPages }}
        </span>
        <div class="toolbar">
          <button
            id="ast-page-prev"
            type="button"
            class="btn"
            :disabled="graph.page <= 1"
            @click="goPrevPage"
          >
            {{ msg.prevBtn }}
          </button>
          <button
            id="ast-page-next"
            type="button"
            class="btn"
            :disabled="graph.page >= graph.totalPages"
            @click="goNextPage"
          >
            {{ msg.nextBtn }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="graph.nodes.length === 0" class="empty-state">
      <h2>{{ msg.astEmptyTitle }}</h2>
      <p v-if="graph.totalNodes === 0">{{ msg.astEmptyBuildHint }}</p>
      <p v-else>{{ msg.astEmptyFilterHint }}</p>
      <code class="cmd-box">./scripts/actualizar-grafos-graphify.sh</code>
    </div>

    <div v-else class="split-grid">
      <div class="ast-canvas-wrap" role="region" tabindex="0" :aria-label="msg.astCanvasAria">
        <svg id="ast-svg" class="ast-svg" :viewBox="svgViewBox" preserveAspectRatio="xMidYMin meet">
          <g id="ast-viewport" :transform="`scale(${zoom})`">
            <g v-for="col in layout.columns" :key="'col-' + col.col">
              <rect
                :x="col.x"
                y="8"
                :width="AST_COL_WIDTH"
                :height="col.height"
                rx="10"
                fill="var(--ast-lane-bg)"
                stroke="var(--ast-lane-border)"
                stroke-width="1"
              />
              <text
                :x="col.x + 10"
                y="28"
                fill="var(--ast-node-sub)"
                font-size="11"
                font-weight="700"
              >
                {{ col.title }}
              </text>
            </g>

            <path
              v-for="edge in layout.edges"
              :key="edge.key"
              :d="edge.pathData"
              fill="none"
              :stroke="edgeStrokeVar(edge.role)"
              :stroke-width="edge.role === 'default' ? 1.4 : 2.4"
              :stroke-dasharray="
                edge.role === 'cycle' || edge.role === 'violation' ? '6 3' : undefined
              "
              :opacity="edge.role === 'default' ? 0.55 : 0.95"
            >
              <title>{{ edge.source }} -> {{ edge.target }} ({{ edge.relation }})</title>
            </path>

            <g
              v-for="item in layout.nodes"
              :key="item.node.id"
              class="ast-node-g"
              tabindex="0"
              role="button"
              :data-node-id="item.node.id"
              :aria-label="nodeAriaLabel(item.node)"
              :aria-pressed="item.node.id === graph.selectedNodeId ? 'true' : 'false'"
              :transform="`translate(${item.x}, ${item.y})`"
              @click="selectSymbol(item.node.id)"
              @keydown.enter.prevent="selectSymbol(item.node.id)"
              @keydown.space.prevent="selectSymbol(item.node.id)"
            >
              <rect
                :width="AST_CARD_WIDTH"
                :height="AST_CARD_HEIGHT"
                rx="8"
                :fill="nodeFillVar(item.node.id)"
                :stroke="nodeStrokeVar(item.node.id)"
                :stroke-width="item.node.id === graph.selectedNodeId ? 2.4 : 1.4"
              />
              <text x="10" y="22" fill="var(--ast-node-text)" font-size="12" font-weight="700">
                {{ truncateSvgText(item.node.label, 25) }}
              </text>
              <text x="10" y="40" fill="var(--ast-node-sub)" font-size="10">
                {{
                  truncateSvgText(
                    `${item.node.kind} · in:${item.node.inDegree} out:${item.node.outDegree}`,
                    30
                  )
                }}
              </text>
              <title>
                {{ item.node.label }} — {{ item.node.sourceLocation || item.node.sourceFile }}
              </title>
            </g>
          </g>
        </svg>
      </div>

      <aside id="ast-detail-panel" class="card panel-stack" :aria-label="msg.astDetailAria">
        <div v-if="selectedNode">
          <h2 class="card-title">{{ selectedNode.label }}</h2>
          <div class="toolbar">
            <span class="badge badge-info">◆ {{ selectedNode.kind }}</span>
            <span class="badge num">in: {{ selectedNode.inDegree }}</span>
            <span class="badge num">out: {{ selectedNode.outDegree }}</span>
            <span
              v-if="cycleIdSet.has(selectedNode.id)"
              class="badge badge-warning"
              data-testid="ast-cycle-badge"
            >
              ▲ {{ msg.astCycleBadge }}
            </span>
          </div>
          <p class="mono">
            {{ selectedNode.sourceLocation || selectedNode.sourceFile || selectedNode.id }}
          </p>
          <button
            v-if="canSendFocus"
            type="button"
            class="btn btn-primary"
            data-testid="send-focus-btn"
            @click="handleSendFocus(selectedNode)"
          >
            {{ msg.astSendFocusBtn }}
          </button>
          <p v-if="focusFeedback" class="kpi-meta" aria-live="polite">{{ focusFeedback }}</p>
        </div>
        <p v-else class="kpi-meta">{{ msg.astSelectPrompt }}</p>

        <div>
          <h3 class="card-title">
            {{ msg.astIncomingTitle }} ({{ graph.incomingCallers.length }})
          </h3>
          <p v-if="graph.incomingCallers.length === 0" class="kpi-meta">{{ msg.astNoIncoming }}</p>
          <ul v-else class="clean-list" role="list">
            <li v-for="caller in graph.incomingCallers" :key="'in-' + caller.id">
              <button type="button" class="list-item-btn" @click="selectSymbol(caller.id)">
                <strong>▲ {{ caller.label }}</strong>
                <div class="mono">{{ caller.sourceFile || caller.id }}</div>
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h3 class="card-title">
            {{ msg.astOutgoingTitle }} ({{ graph.outgoingCallees.length }})
          </h3>
          <p v-if="graph.outgoingCallees.length === 0" class="kpi-meta">{{ msg.astNoOutgoing }}</p>
          <ul v-else class="clean-list" role="list">
            <li v-for="callee in graph.outgoingCallees" :key="'out-' + callee.id">
              <button type="button" class="list-item-btn" @click="selectSymbol(callee.id)">
                <strong>● {{ callee.label }}</strong>
                <div class="mono">{{ callee.sourceFile || callee.id }}</div>
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h3 class="card-title">{{ msg.astCyclesTitle }} ({{ graph.cycleNodeIds.length }})</h3>
          <p v-if="graph.cycleNodeIds.length === 0" class="kpi-meta">{{ msg.astNoCycles }}</p>
          <p v-else class="kpi-meta mono">{{ graph.cycleNodeIds.slice(0, 8).join(', ') }}</p>
        </div>

        <div data-testid="ast-boundaries-summary">
          <h3 class="card-title">
            {{ msg.astBoundariesTitle }} ({{ graph.boundaryViolations.length }})
          </h3>
          <p v-if="!graph.hasBoundariesConfig" class="kpi-meta">
            {{ msg.astNoBoundariesViolations }}
          </p>
          <p v-else-if="graph.boundaryViolations.length === 0" class="kpi-meta">
            {{ msg.astBoundariesClean }}
          </p>
          <ul v-else class="clean-list" role="list">
            <li
              v-for="(v, idx) in graph.boundaryViolations.slice(0, 10)"
              :key="`${v.source}->${v.target}:${idx}`"
            >
              <span class="badge badge-danger">✕ {{ v.kind }}</span>
              <span class="mono"> {{ v.message }}</span>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  </section>
</template>
