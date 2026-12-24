<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SARIF_SEVERITIES,
  type SarifCodeFlow,
  type SarifFindingItem,
  type SarifSeverity,
  type SarifSummaryPayload,
  type StudioLocale,
} from '../../shared/contracts.js';
import { getStudioMessages } from '../i18n/messages.js';

const props = defineProps<{
  sarif: SarifSummaryPayload;
  locale?: StudioLocale;
}>();

const emit = defineEmits<{
  (e: 'filter', payload: { severity?: SarifSeverity; query: string; page: number }): void;
}>();

const msg = computed(() => getStudioMessages(props.locale ?? 'es'));
const selectedSeverity = ref<string>('ALL');
const searchQuery = ref<string>('');

function emitFilter(nextPage: number): void {
  const sev =
    selectedSeverity.value === 'ALL' ? undefined : (selectedSeverity.value as SarifSeverity);
  emit('filter', { severity: sev, query: searchQuery.value, page: nextPage });
}

function onSeverityChange(ev: Event): void {
  selectedSeverity.value = (ev.target as HTMLSelectElement).value;
  emitFilter(1);
}

function onQueryInput(ev: Event): void {
  searchQuery.value = (ev.target as HTMLInputElement).value;
  emitFilter(1);
}

function goPrevPage(): void {
  emitFilter(Math.max(1, props.sarif.page - 1));
}

function goNextPage(): void {
  emitFilter(Math.min(props.sarif.totalPages, props.sarif.page + 1));
}

const BADGE_DANGER = 'badge-danger';
const BADGE_WARNING = 'badge-warning';
const BADGE_INFO = 'badge-info';
const BADGE_SUCCESS = 'badge-success';

function severityClass(sev: SarifSeverity): string {
  if (sev === 'CRITICAL' || sev === 'HIGH') {
    return BADGE_DANGER;
  }
  return sev === 'MEDIUM' ? BADGE_WARNING : BADGE_INFO;
}

function severitySymbol(sev: SarifSeverity): string {
  if (sev === 'CRITICAL' || sev === 'HIGH') {
    return '✕';
  }
  return sev === 'MEDIUM' ? '▲' : '◆';
}

function findingStatusClass(item: SarifFindingItem): string {
  if (item.suppressed || item.baselineStatus === 'expired') {
    return BADGE_WARNING;
  }
  if (item.baselineStatus === 'forbidden') {
    return BADGE_DANGER;
  }
  return item.baselineStatus === 'baselined' ? BADGE_INFO : BADGE_SUCCESS;
}

function findingStatusLabel(item: SarifFindingItem): string {
  if (item.suppressed) {
    return msg.value.sarifSuppressedTag;
  }
  if (item.baselineStatus === 'forbidden') {
    return msg.value.sarifForbiddenTag;
  }
  if (item.baselineStatus === 'expired') {
    return msg.value.sarifExpiredTag;
  }
  return item.baselineStatus === 'baselined'
    ? msg.value.sarifBaselinedTag
    : msg.value.sarifActiveTag;
}

function totalCodeFlowSteps(flows: readonly SarifCodeFlow[]): number {
  return flows.reduce((sum, flow) => sum + flow.steps.length, 0);
}
</script>

<template>
  <section class="panel-stack" :aria-label="msg.sarifSectionAria">
    <div v-if="sarif.warnings.length > 0" class="alert-banner" role="alert">
      <strong>{{ msg.sarifWarningsTitle }}</strong>
      <ul>
        <li v-for="(warn, idx) in sarif.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="kpi-grid">
      <article class="card">
        <div class="kpi-label">CRITICAL</div>
        <div class="kpi-value">{{ sarif.severityCounts.CRITICAL }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">HIGH</div>
        <div class="kpi-value">{{ sarif.severityCounts.HIGH }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">MEDIUM</div>
        <div class="kpi-value">{{ sarif.severityCounts.MEDIUM }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">LOW</div>
        <div class="kpi-value">{{ sarif.severityCounts.LOW }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">{{ msg.sarifIgnoreCard }}</div>
        <div class="kpi-value">{{ sarif.qaIgnoreCount }}</div>
        <div class="kpi-meta">
          {{ msg.sarifSuppressedMeta }}: {{ sarif.suppressionsCount }}
          <span
            v-if="sarif.qaIgnoreScanTruncated"
            class="badge badge-warning"
            data-testid="sarif-truncated-badge"
          >
            {{ msg.sarifTruncatedBadge }}
          </span>
        </div>
      </article>
    </div>

    <article v-if="sarif.baseline?.present" class="card" data-testid="sarif-baseline-bar">
      <div class="toolbar">
        <strong class="kpi-label">{{ msg.sarifBaselineTitle }}</strong>
        <span class="badge badge-info" data-testid="baseline-active-pill">
          ● {{ msg.sarifBaselineActive }}: {{ sarif.baseline.activeCount }}
        </span>
        <span class="badge badge-success" data-testid="baseline-baselined-pill">
          ◆ {{ msg.sarifBaselineBaselined }}: {{ sarif.baseline.baselinedCount }}
        </span>
        <span
          class="badge"
          :class="sarif.baseline.expiredCount > 0 ? BADGE_WARNING : BADGE_INFO"
          data-testid="baseline-expired-pill"
        >
          ▲ {{ msg.sarifBaselineExpired }}: {{ sarif.baseline.expiredCount }}
        </span>
        <span
          v-if="sarif.baseline.forbiddenCount > 0"
          class="badge badge-danger"
          data-testid="baseline-forbidden-pill"
        >
          ✕ {{ msg.sarifBaselineForbidden }}: {{ sarif.baseline.forbiddenCount }}
        </span>
      </div>
    </article>

    <div v-if="sarif.mode === 'virgin' && sarif.filesScanned.length === 0" class="empty-state">
      <h2>{{ msg.sarifVirginTitle }}</h2>
      <p>{{ msg.sarifVirginDesc }}</p>
      <code class="cmd-box">make audit</code>
    </div>

    <article v-else class="card panel-stack">
      <div class="toolbar">
        <label class="field-label" for="sarif-severity-filter">
          {{ msg.forensicsSeverity }}
          <select
            id="sarif-severity-filter"
            :value="selectedSeverity"
            class="select-control"
            @change="onSeverityChange"
          >
            <option value="ALL">{{ msg.allOption }}</option>
            <option v-for="sev in SARIF_SEVERITIES" :key="sev" :value="sev">{{ sev }}</option>
          </select>
        </label>

        <label class="field-label" for="sarif-search-input">
          {{ msg.sarifFilterLabel }}
          <input
            id="sarif-search-input"
            :value="searchQuery"
            type="search"
            class="input-control"
            :placeholder="msg.sarifFilterPlaceholder"
            @input="onQueryInput"
          />
        </label>

        <span class="kpi-meta num">
          {{ sarif.filesScanned.length }} {{ msg.sarifFilesUnit }} · {{ sarif.totalFindings }}
          {{ msg.sarifFindingsUnit }}
        </span>
      </div>

      <p v-if="sarif.findings.length === 0" class="kpi-meta">{{ msg.sarifNoMatches }}</p>
      <div v-else class="table-scroll" tabindex="0">
        <table class="data-table" :aria-label="msg.sarifSectionAria">
          <thead>
            <tr>
              <th scope="col">{{ msg.forensicsSeverity }}</th>
              <th scope="col">{{ msg.sarifRuleCol }}</th>
              <th scope="col">{{ msg.sarifEngineCol }}</th>
              <th scope="col">{{ msg.sarifLocationCol }}</th>
              <th scope="col">{{ msg.sarifMessageCol }}</th>
              <th scope="col">{{ msg.colStatus }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(item, idx) in sarif.findings"
              :key="`${item.ruleId}:${item.file}:${item.line}:${idx}`"
            >
              <td>
                <span class="badge" :class="severityClass(item.severity)">
                  {{ severitySymbol(item.severity) }} {{ item.severity }}
                </span>
              </td>
              <td class="mono">{{ item.ruleId }}</td>
              <td class="mono">{{ item.engine }}</td>
              <td class="mono">{{ item.file }}:{{ item.line }}</td>
              <td>
                <div>{{ item.message }}</div>
                <details
                  v-if="item.codeFlows && item.codeFlows.length > 0"
                  class="code-flow-disclosure"
                  data-testid="sarif-codeflows-details"
                >
                  <summary class="code-flow-summary">
                    {{ msg.sarifCodeFlowsSummary }} ({{ totalCodeFlowSteps(item.codeFlows) }}
                    {{ msg.sarifCodeFlowStepsUnit }})
                  </summary>
                  <div v-for="(flow, fIdx) in item.codeFlows" :key="fIdx" class="code-flow-block">
                    <p v-if="flow.message" class="code-flow-title">{{ flow.message }}</p>
                    <ol class="code-flow-steps">
                      <li
                        v-for="(step, sIdx) in flow.steps"
                        :key="`${step.file}:${step.line}:${sIdx}`"
                      >
                        <span class="mono">{{ step.file }}:{{ step.line }}</span>
                        <span v-if="step.message" class="code-flow-step-msg">
                          — {{ step.message }}
                        </span>
                      </li>
                    </ol>
                  </div>
                </details>
              </td>
              <td>
                <span class="badge" :class="findingStatusClass(item)">
                  {{ findingStatusLabel(item) }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pagination-bar">
        <span class="num">
          {{ msg.astPageLabel }} {{ sarif.page }} {{ msg.pageOfWord }} {{ sarif.totalPages }}
        </span>
        <div class="toolbar">
          <button type="button" class="btn" :disabled="sarif.page <= 1" @click="goPrevPage">
            {{ msg.prevBtn }}
          </button>
          <button
            type="button"
            class="btn"
            :disabled="sarif.page >= sarif.totalPages"
            @click="goNextPage"
          >
            {{ msg.nextBtn }}
          </button>
        </div>
      </div>
    </article>
  </section>
</template>
