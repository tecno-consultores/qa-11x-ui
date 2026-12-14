<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type {
  AstGraphPayload,
  SarifSeverity,
  SarifSummaryPayload,
  SessionForensicsPayload,
  StudioLocale,
  StudioTab,
  WorkspaceListEntry,
  WorkspaceStatePayload,
} from '../shared/contracts.js';
import {
  connectStudioClient,
  createStandaloneStudioClient,
  type StandaloneStudioSnapshot,
  type StudioClient,
  type StudioTheme,
} from './bridge/studioBridge.js';
import { createDefaultStandaloneSnapshot } from './bridge/standaloneSnapshot.js';
import AstExplorerPanel from './components/AstExplorerPanel.vue';
import ForensicsPanel from './components/ForensicsPanel.vue';
import GatesPanel from './components/GatesPanel.vue';
import SarifPanel from './components/SarifPanel.vue';
import { getStudioMessages, resolveStudioLocale } from './i18n/messages.js';

const props = defineProps<{
  client?: StudioClient;
}>();

interface TabDefinition {
  readonly id: StudioTab;
  readonly label: string;
}

interface AstReloadOverrides {
  readonly query?: string;
  readonly selectedNodeId?: string;
  readonly page?: number;
  readonly hopDepth?: number;
}

interface SarifFilterPayload {
  readonly severity?: SarifSeverity;
  readonly query: string;
  readonly page: number;
}

function resolveInitialStandaloneSnapshot(hasClient: boolean): StandaloneStudioSnapshot {
  if (!hasClient && typeof window !== 'undefined' && window.__QA11X_STANDALONE_SNAPSHOT__) {
    return window.__QA11X_STANDALONE_SNAPSHOT__;
  }
  return createDefaultStandaloneSnapshot();
}

const defaults = resolveInitialStandaloneSnapshot(Boolean(props.client));
const activeTab = ref<StudioTab>('gates');
const theme = ref<StudioTheme>('dark');
const manualThemeOverride = ref(false);
const hostLocale = ref<StudioLocale | null>(null);
const manualLocale = ref<StudioLocale | null>(null);
const workspacePath = ref<string | undefined>(undefined);
const availableWorkspaces = ref<readonly WorkspaceListEntry[]>([]);
const loading = ref(false);
const statusNotice = ref('');
const bridgeError = ref('');
const runtimeMode = ref<'mcp' | 'standalone'>('standalone');
const canSendFocus = ref(true);

const workspaceState = ref<WorkspaceStatePayload>(defaults.workspace);
const astGraph = ref<AstGraphPayload>(defaults.ast);
const forensics = ref<SessionForensicsPayload>(defaults.forensics);
const sarif = ref<SarifSummaryPayload>(defaults.sarif);

let activeClient: StudioClient = props.client ?? createStandaloneStudioClient();

const locale = computed<StudioLocale>(() =>
  resolveStudioLocale(manualLocale.value, hostLocale.value, workspaceState.value.config?.lang)
);
const msg = computed(() => getStudioMessages(locale.value));

const tabs = computed<readonly TabDefinition[]>(() => [
  { id: 'gates', label: msg.value.tabGates },
  { id: 'ast', label: msg.value.tabAst },
  { id: 'forensics', label: msg.value.tabForensics },
  { id: 'sarif', label: msg.value.tabSarif },
]);

const modeBadgeClass = computed(() => {
  if (workspaceState.value.mode === 'degraded') {
    return 'badge-warning';
  }
  return workspaceState.value.mode === 'nominal' ? 'badge-success' : 'badge-info';
});

const modeLabel = computed(() => {
  if (workspaceState.value.mode === 'degraded') {
    return msg.value.modeDegraded;
  }
  return workspaceState.value.mode === 'nominal' ? msg.value.modeNominal : msg.value.modeVirgin;
});

function syncDocumentLang(next: StudioLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
}

watch(locale, syncDocumentLang, { immediate: true });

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

function toggleLocale(): void {
  manualLocale.value = locale.value === 'en' ? 'es' : 'en';
}

function recordBridgeFailure(err: unknown): void {
  bridgeError.value = err instanceof Error ? err.message : 'Unexpected studio read error.';
}

async function refreshWorkspaceList(): Promise<void> {
  try {
    const listed = await activeClient.listWorkspaces();
    availableWorkspaces.value = listed.workspaces;
    if (!workspacePath.value && listed.defaultWorkspacePath) {
      workspacePath.value = listed.defaultWorkspacePath;
    }
  } catch {
    availableWorkspaces.value = [];
  }
}

async function refreshAllPanels(): Promise<void> {
  loading.value = true;
  bridgeError.value = '';
  try {
    const [ws, ast, diag, sec] = await Promise.all([
      activeClient.loadWorkspaceState(workspacePath.value),
      activeClient.loadAstGraph({
        workspacePath: workspacePath.value,
        query: astGraph.value.query,
        selectedNodeId: astGraph.value.selectedNodeId ?? undefined,
        page: astGraph.value.page,
        hopDepth: astGraph.value.hopDepth,
      }),
      activeClient.loadSessionForensics(workspacePath.value),
      activeClient.loadSarifSummary({ workspacePath: workspacePath.value }),
    ]);
    workspaceState.value = ws;
    astGraph.value = ast;
    forensics.value = diag;
    sarif.value = sec;
    statusNotice.value = `${msg.value.updatedPrefix} (${ws.workspaceName})`;
  } catch (err: unknown) {
    recordBridgeFailure(err);
  } finally {
    loading.value = false;
  }
}

async function handleWorkspaceChange(ev: Event): Promise<void> {
  workspacePath.value = (ev.target as HTMLSelectElement).value || undefined;
  await refreshAllPanels();
}

async function reloadAst(overrides: AstReloadOverrides): Promise<void> {
  try {
    bridgeError.value = '';
    astGraph.value = await activeClient.loadAstGraph({
      workspacePath: workspacePath.value,
      query: overrides.query ?? astGraph.value.query,
      selectedNodeId: overrides.selectedNodeId,
      page: overrides.page ?? astGraph.value.page,
      hopDepth: overrides.hopDepth ?? astGraph.value.hopDepth,
    });
  } catch (err: unknown) {
    recordBridgeFailure(err);
  }
}

async function handleAstSearch(query: string): Promise<void> {
  await reloadAst({ query, page: 1 });
}

async function handleAstSelect(nodeId: string): Promise<void> {
  await reloadAst({ selectedNodeId: nodeId });
}

async function handleAstPageChange(page: number): Promise<void> {
  await reloadAst({ selectedNodeId: astGraph.value.selectedNodeId ?? undefined, page });
}

async function handleAstHopChange(hopDepth: number): Promise<void> {
  await reloadAst({ selectedNodeId: astGraph.value.selectedNodeId ?? undefined, hopDepth });
}

async function handleSendFocus(payload: { text: string; label: string }): Promise<void> {
  statusNotice.value = await activeClient.sendFocusToChat(payload.text, payload.label);
}

async function handleSarifFilter(payload: SarifFilterPayload): Promise<void> {
  try {
    bridgeError.value = '';
    sarif.value = await activeClient.loadSarifSummary({
      workspacePath: workspacePath.value,
      severity: payload.severity,
      query: payload.query,
      page: payload.page,
    });
  } catch (err: unknown) {
    recordBridgeFailure(err);
  }
}

function selectTab(tab: StudioTab): void {
  activeTab.value = tab;
}

function handleTabKeydown(ev: KeyboardEvent, idx: number): void {
  const total = tabs.value.length;
  const keyOffsets: Readonly<Record<string, number | undefined>> = {
    ArrowRight: (idx + 1) % total,
    ArrowLeft: (idx - 1 + total) % total,
    Home: 0,
    End: total - 1,
  };
  const nextIndex = keyOffsets[ev.key];
  if (nextIndex === undefined) {
    return;
  }
  ev.preventDefault();
  activeTab.value = tabs.value[nextIndex].id;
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
      onHostLocale: (nextHostLocale) => {
        hostLocale.value = nextHostLocale;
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
  await refreshWorkspaceList();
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
            {{ workspaceState.workspaceName }} · {{ msg.readOnlyLabel }} ({{ runtimeMode }})
          </p>
        </div>
        <span class="badge" :class="modeBadgeClass">{{ modeLabel }}</span>
      </div>

      <div class="studio-actions">
        <label v-if="availableWorkspaces.length > 1" class="field-label" for="workspace-selector">
          {{ msg.workspaceLabel }}
          <select
            id="workspace-selector"
            data-testid="workspace-selector"
            class="select-control"
            :value="workspacePath ?? ''"
            @change="handleWorkspaceChange"
          >
            <option v-for="ws in availableWorkspaces" :key="ws.path" :value="ws.path">
              {{ ws.name }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="btn"
          data-testid="locale-toggle"
          :aria-pressed="locale === 'en' ? 'true' : 'false'"
          @click="toggleLocale"
        >
          {{ msg.localeToggleLabel }} ({{ locale.toUpperCase() }})
        </button>
        <button
          type="button"
          class="btn"
          data-testid="refresh-btn"
          :disabled="loading"
          @click="refreshAllPanels"
        >
          {{ msg.refreshBtn }}
        </button>
        <button
          type="button"
          class="btn"
          data-testid="theme-toggle"
          :aria-pressed="theme === 'light' ? 'true' : 'false'"
          @click="toggleTheme"
        >
          {{ theme === 'dark' ? msg.themeToLight : msg.themeToDark }}
        </button>
      </div>
    </header>

    <div class="studio-tablist" role="tablist" :aria-label="msg.tablistAria">
      <button
        v-for="(tab, idx) in tabs"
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
        v-if="bridgeError"
        class="alert-banner"
        role="alert"
        data-testid="bridge-error-banner"
        style="margin-bottom: 12px"
      >
        <strong>{{ msg.bridgeErrorTitle }}</strong> {{ bridgeError }}
      </div>

      <div
        v-if="activeTab === 'gates'"
        id="panel-gates"
        role="tabpanel"
        aria-labelledby="tab-gates"
      >
        <GatesPanel :state="workspaceState" :locale="locale" />
      </div>

      <div v-else-if="activeTab === 'ast'" id="panel-ast" role="tabpanel" aria-labelledby="tab-ast">
        <AstExplorerPanel
          :graph="astGraph"
          :can-send-focus="canSendFocus"
          :locale="locale"
          @search="handleAstSearch"
          @select="handleAstSelect"
          @page-change="handleAstPageChange"
          @hop-change="handleAstHopChange"
          @send-focus="handleSendFocus"
        />
      </div>

      <div
        v-else-if="activeTab === 'forensics'"
        id="panel-forensics"
        role="tabpanel"
        aria-labelledby="tab-forensics"
      >
        <ForensicsPanel :forensics="forensics" :locale="locale" />
      </div>

      <div v-else id="panel-sarif" role="tabpanel" aria-labelledby="tab-sarif">
        <SarifPanel :sarif="sarif" :locale="locale" @filter="handleSarifFilter" />
      </div>
    </main>

    <footer class="studio-footer">
      <span>{{ msg.footerBanner }}</span>
      <span aria-live="polite">{{ statusNotice || msg.footerIdleNotice }}</span>
    </footer>
  </div>
</template>
