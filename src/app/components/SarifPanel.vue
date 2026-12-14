<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SARIF_SEVERITIES,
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

function severityClass(sev: SarifSeverity): string {
  if (sev === 'CRITICAL' || sev === 'HIGH') {
    return 'badge-danger';
  }
  return sev === 'MEDIUM' ? 'badge-warning' : 'badge-info';
}

function severitySymbol(sev: SarifSeverity): string {
  if (sev === 'CRITICAL' || sev === 'HIGH') {
    return '✕';
  }
  return sev === 'MEDIUM' ? '▲' : '◆';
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
              <td>{{ item.message }}</td>
              <td>
                <span class="badge" :class="item.suppressed ? 'badge-warning' : 'badge-success'">
                  {{ item.suppressed ? msg.sarifSuppressedTag : msg.sarifActiveTag }}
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
