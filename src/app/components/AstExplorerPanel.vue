<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { AstGraphNode, AstGraphPayload } from '../../shared/contracts.js';
import {
  AST_CARD_HEIGHT,
  AST_CARD_WIDTH,
  AST_COL_WIDTH,
  clampAstZoom,
  computeAstSvgLayout,
  truncateSvgText,
} from '../utils/astLayout.js';

const props = defineProps<{
  graph: AstGraphPayload;
  canSendFocus: boolean;
}>();

const emit = defineEmits<{
  (e: 'search', query: string): void;
  (e: 'select', nodeId: string): void;
  (e: 'send-focus', payload: { text: string; label: string }): void;
}>();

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

const layout = computed(() =>
  computeAstSvgLayout(props.graph.nodes, props.graph.edges, props.graph.selectedNodeId)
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

const incomingIdSet = computed(() => new Set(props.graph.incomingCallers.map((n) => n.id)));
const outgoingIdSet = computed(() => new Set(props.graph.outgoingCallees.map((n) => n.id)));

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
  if (incomingIdSet.value.has(nodeId)) {
    return 'var(--ast-node-in-border)';
  }
  return outgoingIdSet.value.has(nodeId) ? 'var(--ast-node-out-border)' : 'var(--ast-node-border)';
}

function edgeStrokeVar(role: 'incoming' | 'outgoing' | 'default'): string {
  if (role === 'incoming') {
    return 'var(--ast-edge-in)';
  }
  return role === 'outgoing' ? 'var(--ast-edge-out)' : 'var(--ast-edge-default)';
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

function selectSymbol(nodeId: string): void {
  focusFeedback.value = '';
  emit('select', nodeId);
}

function buildFocusContextMessage(node: AstGraphNode): string {
  const callers = props.graph.incomingCallers.map((n) => n.label).join(', ') || 'ninguno';
  const callees = props.graph.outgoingCallees.map((n) => n.label).join(', ') || 'ninguno';
  return [
    `[QA-11X AST Focus] Symbol: ${node.label} (${node.kind})`,
    `Location: ${node.sourceLocation || node.sourceFile || node.id}`,
    `Incoming callers (${props.graph.incomingCallers.length}): ${callers}`,
    `Outgoing callees (${props.graph.outgoingCallees.length}): ${callees}`,
  ].join('\n');
}

function handleSendFocus(): void {
  const node = selectedNode.value;
  if (!node) {
    return;
  }
  const text = buildFocusContextMessage(node);
  emit('send-focus', { text, label: node.label });
  focusFeedback.value = `Foco solicitado para ${node.label}`;
}
</script>

<template>
  <section
    class="panel-stack"
    aria-label="Explorador AST Blast-Radius"
    @keydown="handleCanvasKeydown"
  >
    <div v-if="graph.warnings.length > 0" class="alert-banner" role="alert">
      <strong>▲ Advertencias del grafo AST:</strong>
      <ul>
        <li v-for="(warn, idx) in graph.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="card">
      <div class="toolbar">
        <label class="field-label" for="ast-search">
          Buscar símbolo
          <input
            id="ast-search"
            :value="searchInput"
            type="search"
            class="input-control"
            placeholder="Filtrar por función, archivo o tipo..."
            @input="onSearchInput"
          />
        </label>

        <div class="toolbar" role="group" aria-label="Controles de zoom AST">
          <button
            id="ast-zoom-out"
            type="button"
            class="btn"
            aria-label="Alejar grafo"
            @click="zoomOut"
          >
            −
          </button>
          <span id="ast-zoom-readout" class="badge num">{{ zoomPctLabel }}</span>
          <button
            id="ast-zoom-in"
            type="button"
            class="btn"
            aria-label="Acercar grafo"
            @click="zoomIn"
          >
            +
          </button>
          <button id="ast-zoom-reset" type="button" class="btn" @click="zoomReset">Reset</button>
        </div>

        <span class="kpi-meta num">
          {{ graph.nodes.length }}/{{ graph.totalNodes }} nodos · {{ graph.edges.length }} aristas
          <span v-if="graph.truncated"> (truncado a {{ graph.maxNodes }})</span>
        </span>
      </div>
    </div>

    <div v-if="graph.nodes.length === 0" class="empty-state">
      <h2>Sin nodos AST disponibles</h2>
      <p v-if="graph.totalNodes === 0">
        Construye el grafo AST <code>graphify-out/graph.json</code> para visualizar el radio de
        impacto de símbolos y llamadores.
      </p>
      <p v-else>Ningún símbolo coincide con el filtro actual.</p>
      <code class="cmd-box">./scripts/actualizar-grafos-graphify.sh</code>
    </div>

    <div v-else class="split-grid">
      <div
        class="ast-canvas-wrap"
        role="region"
        tabindex="0"
        aria-label="Lienzo SVG de grafo AST (atajos +, -, 0)"
      >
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
              :aria-label="`${item.node.label} (${item.node.kind}) en ${item.node.sourceFile || item.node.id}`"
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

      <aside id="ast-detail-panel" class="card panel-stack" aria-label="Detalle del símbolo AST">
        <div v-if="selectedNode">
          <h2 class="card-title">{{ selectedNode.label }}</h2>
          <div class="toolbar">
            <span class="badge badge-info">◆ {{ selectedNode.kind }}</span>
            <span class="badge num">in: {{ selectedNode.inDegree }}</span>
            <span class="badge num">out: {{ selectedNode.outDegree }}</span>
          </div>
          <p class="mono">
            {{ selectedNode.sourceLocation || selectedNode.sourceFile || selectedNode.id }}
          </p>
          <button
            v-if="canSendFocus"
            type="button"
            class="btn btn-primary"
            data-testid="send-focus-btn"
            @click="handleSendFocus"
          >
            Enviar foco al chat
          </button>
          <p v-if="focusFeedback" class="kpi-meta" aria-live="polite">{{ focusFeedback }}</p>
        </div>
        <p v-else class="kpi-meta">
          Selecciona un nodo con clic o teclado (Enter/Space) para inspeccionar su radio de impacto.
        </p>

        <div>
          <h3 class="card-title">Llamadores entrantes ({{ graph.incomingCallers.length }})</h3>
          <p v-if="graph.incomingCallers.length === 0" class="kpi-meta">
            Sin llamadores entrantes.
          </p>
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
          <h3 class="card-title">Dependencias salientes ({{ graph.outgoingCallees.length }})</h3>
          <p v-if="graph.outgoingCallees.length === 0" class="kpi-meta">
            Sin dependencias salientes.
          </p>
          <ul v-else class="clean-list" role="list">
            <li v-for="callee in graph.outgoingCallees" :key="'out-' + callee.id">
              <button type="button" class="list-item-btn" @click="selectSymbol(callee.id)">
                <strong>● {{ callee.label }}</strong>
                <div class="mono">{{ callee.sourceFile || callee.id }}</div>
              </button>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  </section>
</template>
