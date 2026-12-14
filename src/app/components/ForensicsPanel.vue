<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  FORENSIC_DIMENSIONS,
  type ForensicSeverity,
  type SessionForensicsPayload,
  type StudioLocale,
} from '../../shared/contracts.js';
import { getStudioMessages } from '../i18n/messages.js';

const props = defineProps<{
  forensics: SessionForensicsPayload;
  locale?: StudioLocale;
}>();

const msg = computed(() => getStudioMessages(props.locale ?? 'es'));
const selectedDimension = ref<string>('all');
const selectedSeverity = ref<string>('all');

const maxToolCount = computed(() => {
  const counts = props.forensics.tokenAndTurnStats.top_tools.map((t) => t.count);
  return Math.max(1, ...counts);
});

const filteredFindings = computed(() =>
  props.forensics.findings.filter((item) => {
    const dimOk = selectedDimension.value === 'all' || item.dimension === selectedDimension.value;
    const sevOk = selectedSeverity.value === 'all' || item.severity === selectedSeverity.value;
    return dimOk && sevOk;
  })
);

function toolBarWidth(count: number): string {
  return `${Math.max(4, Math.round((count / maxToolCount.value) * 100))}%`;
}

function severityBadgeClass(sev: ForensicSeverity): string {
  if (sev === 'HIGH') {
    return 'badge-danger';
  }
  return sev === 'MEDIUM' ? 'badge-warning' : 'badge-info';
}

function severityPrefix(sev: ForensicSeverity): string {
  if (sev === 'HIGH') {
    return '✕';
  }
  return sev === 'MEDIUM' ? '▲' : '◆';
}
</script>

<template>
  <section class="panel-stack" :aria-label="msg.forensicsSectionAria">
    <div v-if="forensics.warnings.length > 0" class="alert-banner" role="alert">
      <strong>{{ msg.forensicsWarningsTitle }}</strong>
      <ul>
        <li v-for="(warn, idx) in forensics.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="kpi-grid">
      <article class="card">
        <div class="kpi-label">{{ msg.forensicsEvents }}</div>
        <div class="kpi-value">{{ forensics.tokenAndTurnStats.total_events }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">{{ msg.forensicsToolCalls }}</div>
        <div class="kpi-value">{{ forensics.tokenAndTurnStats.tool_calls }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">{{ msg.forensicsTokens }}</div>
        <div class="kpi-value">{{ forensics.tokenAndTurnStats.approx_tokens }}</div>
      </article>
      <article class="card">
        <div class="kpi-label">{{ msg.forensicsFindings }}</div>
        <div class="kpi-value">{{ forensics.totalFindings }}</div>
        <div class="kpi-meta">
          {{ forensics.sourceFile ?? msg.forensicsNoReport }}
          <span v-if="forensics.schemaVersion"> · v{{ forensics.schemaVersion }}</span>
          <span v-if="forensics.redactLevel"> ({{ forensics.redactLevel }})</span>
        </div>
      </article>
    </div>

    <div v-if="forensics.mode === 'virgin'" class="empty-state">
      <h2>{{ msg.forensicsVirginTitle }}</h2>
      <p>{{ msg.forensicsVirginDesc }}</p>
      <code class="cmd-box">
        npx @sinfallas/mcp-qa-11x diagnose-session --json &gt;
        .agents/artifacts/diagnose-session.json
      </code>
    </div>

    <template v-else>
      <article class="card">
        <h2 class="card-title">
          {{ msg.forensicsTimelineTitle }} ({{ forensics.skillTimeline.length }})
        </h2>
        <p v-if="forensics.skillTimeline.length === 0" class="kpi-meta">
          {{ msg.forensicsNoSkills }}
        </p>
        <div v-else class="timeline-row">
          <div
            v-for="(item, idx) in forensics.skillTimeline"
            :key="item.skill + idx"
            class="timeline-chip"
          >
            <strong>{{ item.skill }}</strong>
            <span class="mono">{{ item.citation }}</span>
          </div>
        </div>
      </article>

      <article class="card">
        <h2 class="card-title">{{ msg.forensicsTopToolsTitle }}</h2>
        <p v-if="forensics.tokenAndTurnStats.top_tools.length === 0" class="kpi-meta">
          {{ msg.forensicsNoTools }}
        </p>
        <div v-else>
          <div
            v-for="entry in forensics.tokenAndTurnStats.top_tools"
            :key="entry.tool"
            class="bar-row"
          >
            <span class="mono">{{ entry.tool }}</span>
            <div class="bar-track" aria-hidden="true">
              <div class="bar-fill" :style="{ width: toolBarWidth(entry.count) }"></div>
            </div>
            <span class="num mono">{{ entry.count }}</span>
          </div>
        </div>
      </article>

      <article class="card panel-stack">
        <div class="toolbar">
          <h2 class="card-title" style="margin: 0; margin-right: auto">
            {{ msg.forensicsFindingsTitle }} ({{ filteredFindings.length }}/{{
              forensics.findings.length
            }})
          </h2>
          <label class="field-label" for="forensics-dimension-filter">
            {{ msg.forensicsDimension }}
            <select
              id="forensics-dimension-filter"
              v-model="selectedDimension"
              class="select-control"
            >
              <option value="all">{{ msg.allOption }}</option>
              <option v-for="dim in FORENSIC_DIMENSIONS" :key="dim" :value="dim">
                {{ dim }} ({{ forensics.dimensionsSummary[dim] }})
              </option>
            </select>
          </label>
          <label class="field-label" for="forensics-severity-filter">
            {{ msg.forensicsSeverity }}
            <select
              id="forensics-severity-filter"
              v-model="selectedSeverity"
              class="select-control"
            >
              <option value="all">{{ msg.allOption }}</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="INFO">INFO</option>
            </select>
          </label>
        </div>

        <p v-if="filteredFindings.length === 0" class="kpi-meta">{{ msg.forensicsNoMatches }}</p>
        <div v-else class="table-scroll" tabindex="0">
          <table class="data-table" :aria-label="msg.forensicsFindingsTitle">
            <thead>
              <tr>
                <th scope="col">{{ msg.forensicsSeverity }}</th>
                <th scope="col">{{ msg.forensicsDimension }}</th>
                <th scope="col">{{ msg.forensicsCitationCol }}</th>
                <th scope="col">{{ msg.forensicsDetailCol }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(finding, idx) in filteredFindings" :key="finding.citation + idx">
                <td>
                  <span class="badge" :class="severityBadgeClass(finding.severity)">
                    {{ severityPrefix(finding.severity) }} {{ finding.severity }}
                  </span>
                </td>
                <td class="mono">{{ finding.dimension }}</td>
                <td class="mono">{{ finding.citation }}</td>
                <td>{{ finding.message }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </template>
  </section>
</template>
