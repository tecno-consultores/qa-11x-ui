<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { ref } from 'vue';
import {
  SARIF_SEVERITIES,
  type SarifSeverity,
  type SarifSummaryPayload,
} from '../../shared/contracts.js';

const props = defineProps<{
  sarif: SarifSummaryPayload;
}>();

const emit = defineEmits<{
  (e: 'filter', payload: { severity?: SarifSeverity; query: string; page: number }): void;
}>();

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
  <section class="panel-stack" aria-label="SARIF e Higiene de Gobernanza">
    <div v-if="sarif.warnings.length > 0" class="alert-banner" role="alert">
      <strong>▲ Advertencias SARIF:</strong>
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
        <div class="kpi-label">Supresiones / qa-11x-ignore</div>
        <div class="kpi-value">{{ sarif.qaIgnoreCount }}</div>
        <div class="kpi-meta">SARIF suprimidos: {{ sarif.suppressionsCount }}</div>
      </article>
    </div>

    <div v-if="sarif.mode === 'virgin' && sarif.filesScanned.length === 0" class="empty-state">
      <h2>Sin artefactos SARIF en el workspace</h2>
      <p>
        Ejecuta el escaneo estático QA-11X para emitir reportes <code>.sarif</code> en
        <code>.agents/artifacts/</code> o <code>.agents/.cache/sarif/</code>.
      </p>
      <code class="cmd-box">make audit</code>
    </div>

    <article v-else class="card panel-stack">
      <div class="toolbar">
        <label class="field-label" for="sarif-severity-filter">
          Severidad
          <select
            id="sarif-severity-filter"
            :value="selectedSeverity"
            class="select-control"
            @change="onSeverityChange"
          >
            <option value="ALL">Todas</option>
            <option v-for="sev in SARIF_SEVERITIES" :key="sev" :value="sev">{{ sev }}</option>
          </select>
        </label>

        <label class="field-label" for="sarif-search-input">
          Filtrar regla o archivo
          <input
            id="sarif-search-input"
            :value="searchQuery"
            type="search"
            class="input-control"
            placeholder="Ej. SEC-PATH-01, security.ts..."
            @input="onQueryInput"
          />
        </label>

        <span class="kpi-meta num">
          {{ sarif.filesScanned.length }} archivo(s) SARIF · {{ sarif.totalFindings }} hallazgo(s)
        </span>
      </div>

      <p v-if="sarif.findings.length === 0" class="kpi-meta">
        No hay hallazgos SARIF que coincidan con el filtro activo.
      </p>
      <div v-else class="table-scroll">
        <table class="data-table" aria-label="Hallazgos SARIF">
          <thead>
            <tr>
              <th scope="col">Severidad</th>
              <th scope="col">Regla</th>
              <th scope="col">Motor</th>
              <th scope="col">Ubicación</th>
              <th scope="col">Mensaje</th>
              <th scope="col">Estado</th>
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
                  {{ item.suppressed ? '▲ SUPRIMIDO' : '● ACTIVO' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="pagination-bar">
        <span class="num">Página {{ sarif.page }} de {{ sarif.totalPages }}</span>
        <div class="toolbar">
          <button type="button" class="btn" :disabled="sarif.page <= 1" @click="goPrevPage">
            Anterior
          </button>
          <button
            type="button"
            class="btn"
            :disabled="sarif.page >= sarif.totalPages"
            @click="goNextPage"
          >
            Siguiente
          </button>
        </div>
      </div>
    </article>
  </section>
</template>
