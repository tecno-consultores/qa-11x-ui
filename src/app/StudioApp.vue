<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type {
  AstGraphPayload,
  SarifSeverity,
  SarifSummaryPayload,
  SessionForensicsPayload,
  StudioTab,
  WorkspaceStatePayload,
} from '../shared/contracts.js';
import {
  connectStudioClient,
  createStandaloneStudioClient,
  type StudioClient,
  type StudioTheme,
} from './bridge/studioBridge.js';
import { createDefaultStandaloneSnapshot } from './bridge/standaloneSnapshot.js';
import AstExplorerPanel from './components/AstExplorerPanel.vue';
import ForensicsPanel from './components/ForensicsPanel.vue';
import GatesPanel from './components/GatesPanel.vue';
import SarifPanel from './components/SarifPanel.vue';

const props = defineProps<{
  client?: StudioClient;
}>();

interface TabDefinition {
  readonly id: StudioTab;
  readonly label: string;
}

const TABS: readonly TabDefinition[] = [
  { id: 'gates', label: 'Gates & Flight Recorder' },
  { id: 'ast', label: 'AST Blast-Radius' },
  { id: 'forensics', label: 'Session Forensics' },
  { id: 'sarif', label: 'SARIF & Hygiene' },
];

const defaults = createDefaultStandaloneSnapshot();
const activeTab = ref<StudioTab>('gates');
const theme = ref<StudioTheme>('dark');
const manualThemeOverride = ref(false);
const workspacePath = ref<string | undefined>(undefined);
const loading = ref(false);
const statusNotice = ref('');
const runtimeMode = ref<'mcp' | 'standalone'>('standalone');
const canSendFocus = ref(true);

const workspaceState = ref<WorkspaceStatePayload>(defaults.workspace);
const astGraph = ref<AstGraphPayload>(defaults.ast);
const forensics = ref<SessionForensicsPayload>(defaults.forensics);
const sarif = ref<SarifSummaryPayload>(defaults.sarif);

let activeClient: StudioClient = props.client ?? createStandaloneStudioClient();

const modeBadgeClass = computed(() => {
  if (workspaceState.value.mode === 'degraded') {
    return 'badge-warning';
  }
  return workspaceState.value.mode === 'nominal' ? 'badge-success' : 'badge-info';
});

const modeLabel = computed(() => {
  if (workspaceState.value.mode === 'degraded') {
    return '▲ DEGRADADO';
  }
  return workspaceState.value.mode === 'nominal' ? '● NOMINAL' : '◆ VIRGEN';
});

function applyThemeToDocument(next: StudioTheme): void {
  theme.value = next;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = next;
  }
}

function toggleTheme(): void {
  manualThemeOverride.value = true;
  applyThemeToDocument(theme.value === 'dark' ? 'light' : 'dark');
}

async function refreshAllPanels(): Promise<void> {
  loading.value = true;
  try {
    const [ws, ast, diag, sec] = await Promise.all([
      activeClient.loadWorkspaceState(workspacePath.value),
      activeClient.loadAstGraph({
        workspacePath: workspacePath.value,
        query: astGraph.value.query,
        selectedNodeId: astGraph.value.selectedNodeId ?? undefined,
      }),
      activeClient.loadSessionForensics(workspacePath.value),
      activeClient.loadSarifSummary({ workspacePath: workspacePath.value }),
    ]);
    workspaceState.value = ws;
    astGraph.value = ast;
    forensics.value = diag;
    sarif.value = sec;
    statusNotice.value = `Actualizado (${ws.workspaceName})`;
  } finally {
    loading.value = false;
  }
}

async function handleAstSearch(query: string): Promise<void> {
  astGraph.value = await activeClient.loadAstGraph({
    workspacePath: workspacePath.value,
    query,
  });
}

async function handleAstSelect(nodeId: string): Promise<void> {
  astGraph.value = await activeClient.loadAstGraph({
    workspacePath: workspacePath.value,
    query: astGraph.value.query,
    selectedNodeId: nodeId,
  });
}

async function handleSendFocus(payload: { text: string; label: string }): Promise<void> {
  statusNotice.value = await activeClient.sendFocusToChat(payload.text, payload.label);
}

async function handleSarifFilter(payload: {
  severity?: SarifSeverity;
  query: string;
  page: number;
}): Promise<void> {
  sarif.value = await activeClient.loadSarifSummary({
    workspacePath: workspacePath.value,
    severity: payload.severity,
    query: payload.query,
    page: payload.page,
  });
}

function selectTab(tab: StudioTab): void {
  activeTab.value = tab;
}

function handleTabKeydown(ev: KeyboardEvent, idx: number): void {
  const keyOffsets: Readonly<Record<string, number | undefined>> = {
    ArrowRight: (idx + 1) % TABS.length,
    ArrowLeft: (idx - 1 + TABS.length) % TABS.length,
    Home: 0,
    End: TABS.length - 1,
  };
  const nextIndex = keyOffsets[ev.key];
  if (nextIndex === undefined) {
    return;
  }
  ev.preventDefault();
  const nextTab = TABS[nextIndex];
  if (nextTab) {
    activeTab.value = nextTab.id;
  }
}

onMounted(async () => {
  applyThemeToDocument(theme.value);
  if (props.client) {
    activeClient = props.client;
  } else {
    activeClient = await connectStudioClient({
      onHostTheme: (hostTheme) => {
        if (!manualThemeOverride.value) {
          applyThemeToDocument(hostTheme);
        }
      },
      onOpenContext: (ctx) => {
        if (ctx.initialTab) {
          activeTab.value = ctx.initialTab;
        }
        if (ctx.workspacePath) {
          workspacePath.value = ctx.workspacePath;
        }
        void refreshAllPanels();
      },
    });
  }
  runtimeMode.value = activeClient.runtimeMode;
  canSendFocus.value = activeClient.canSendFocusToChat();
  await refreshAllPanels();
});
</script>

<template>
  <div class="studio-shell">
    <header class="studio-header">
      <div class="studio-brand">
        <div class="studio-logo" aria-hidden="true">11X</div>
        <div class="studio-title-block">
          <h1>QA-11X Studio</h1>
          <p class="studio-subtitle">
            {{ workspaceState.workspaceName }} · Solo-Lectura ({{ runtimeMode }})
          </p>
        </div>
        <span class="badge" :class="modeBadgeClass">{{ modeLabel }}</span>
      </div>

      <div class="studio-actions">
        <button
          type="button"
          class="btn"
          data-testid="refresh-btn"
          :disabled="loading"
          @click="refreshAllPanels"
        >
          🔄 Refrescar
        </button>
        <button
          type="button"
          class="btn"
          data-testid="theme-toggle"
          :aria-pressed="theme === 'light' ? 'true' : 'false'"
          @click="toggleTheme"
        >
          {{
            theme === 'dark' ? 'Dark | Light (Cambiar a Claro)' : 'Light | Dark (Cambiar a Oscuro)'
          }}
        </button>
      </div>
    </header>

    <div class="studio-tablist" role="tablist" aria-label="Paneles de QA-11X Studio">
      <button
        v-for="(tab, idx) in TABS"
        :id="`tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        class="studio-tab"
        :aria-selected="activeTab === tab.id ? 'true' : 'false'"
        :aria-controls="`panel-${tab.id}`"
        :tabindex="activeTab === tab.id ? 0 : -1"
        @click="selectTab(tab.id)"
        @keydown="handleTabKeydown($event, idx)"
      >
        {{ tab.label }}
      </button>
    </div>

    <main class="studio-main">
      <div
        v-if="activeTab === 'gates'"
        id="panel-gates"
        role="tabpanel"
        aria-labelledby="tab-gates"
      >
        <GatesPanel :state="workspaceState" />
      </div>

      <div v-else-if="activeTab === 'ast'" id="panel-ast" role="tabpanel" aria-labelledby="tab-ast">
        <AstExplorerPanel
          :graph="astGraph"
          :can-send-focus="canSendFocus"
          @search="handleAstSearch"
          @select="handleAstSelect"
          @send-focus="handleSendFocus"
        />
      </div>

      <div
        v-else-if="activeTab === 'forensics'"
        id="panel-forensics"
        role="tabpanel"
        aria-labelledby="tab-forensics"
      >
        <ForensicsPanel :forensics="forensics" />
      </div>

      <div v-else id="panel-sarif" role="tabpanel" aria-labelledby="tab-sarif">
        <SarifPanel :sarif="sarif" @filter="handleSarifFilter" />
      </div>
    </main>

    <footer class="studio-footer">
      <span>QA-11X Studio v0.1.0 · Modo Solo-Lectura · SEP-1865 Single-File</span>
      <span aria-live="polite">{{
        statusNotice || 'Sin mutaciones en el workspace observado'
      }}</span>
    </footer>
  </div>
</template>
