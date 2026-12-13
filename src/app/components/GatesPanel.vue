<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed } from 'vue';
import type { WorkspaceStatePayload } from '../../shared/contracts.js';

const props = defineProps<{
  state: WorkspaceStatePayload;
}>();

const VERDICT_MERGE_OK = 'APTO PARA MERGE';
const VERDICT_BLOCKED = 'BLOQUEADO';
const BADGE_SUCCESS = 'badge-success';
const BADGE_DANGER = 'badge-danger';
const BADGE_WARNING = 'badge-warning';
const BADGE_INFO = 'badge-info';

const tierLabel = computed(() => (props.state.config?.tier ?? 'standard').toUpperCase());
const verdictText = computed(() => props.state.attestation?.verdict ?? 'SIN ATESTACIÓN');
const verdictClass = computed(() => {
  const verdict = props.state.attestation?.verdict ?? '';
  if (verdict === VERDICT_MERGE_OK) {
    return BADGE_SUCCESS;
  }
  return verdict === VERDICT_BLOCKED ? BADGE_DANGER : BADGE_INFO;
});
const verdictIcon = computed(() => {
  const verdict = props.state.attestation?.verdict ?? '';
  if (verdict === VERDICT_MERGE_OK) {
    return '●';
  }
  return verdict === VERDICT_BLOCKED ? '✕' : '◆';
});

const diffCovLabel = computed(() => {
  const diff = props.state.attestation?.diff_coverage;
  if (!diff) {
    return 'N/A';
  }
  return `${diff.line_coverage_pct.toFixed(1)}% / ${diff.branch_coverage_pct.toFixed(1)}%`;
});

const breakerBadgeClass = computed(() => {
  if (!props.state.breakerHealth.hasData) {
    return BADGE_INFO;
  }
  return props.state.breakerHealth.blocked ? BADGE_DANGER : BADGE_SUCCESS;
});

const breakerStatusText = computed(() => {
  if (!props.state.breakerHealth.hasData) {
    return '◆ SIN DATOS';
  }
  return props.state.breakerHealth.blocked ? '✕ BLOQUEADO' : '● LIMPIO';
});

function stageBadgeClass(status: 'PASS' | 'FAIL' | 'BLOCKED'): string {
  if (status === 'PASS') {
    return BADGE_SUCCESS;
  }
  return status === 'BLOCKED' ? BADGE_DANGER : BADGE_WARNING;
}

function stageBadgePrefix(status: 'PASS' | 'FAIL' | 'BLOCKED'): string {
  if (status === 'PASS') {
    return '●';
  }
  return status === 'BLOCKED' ? '✕' : '▲';
}
</script>

<template>
  <section class="panel-stack" aria-label="Gates y Flight Recorder">
    <div v-if="state.warnings.length > 0" class="alert-banner" role="alert">
      <strong>▲ Modo degradado detectado:</strong> algunos artefactos no pudieron leerse o fueron
      rechazados por seguridad.
      <ul>
        <li v-for="(warn, idx) in state.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="kpi-grid">
      <article class="card">
        <div class="kpi-label">Tier QA-11X</div>
        <div class="kpi-value">{{ tierLabel }}</div>
        <div class="kpi-meta">
          <span v-if="state.config">
            Schema v{{ state.config.schemaVersion ?? 'N/A' }} ·
            {{ state.config.stacks.join(', ') || 'general' }}
          </span>
          <span v-else>Sin .qa-11x.json detectado</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">Veredicto PR</div>
        <div class="kpi-value">
          <span class="badge" :class="verdictClass">{{ verdictIcon }} {{ verdictText }}</span>
        </div>
        <div class="kpi-meta">
          <span v-if="state.attestation">
            Riesgo: {{ state.attestation.risk_level }} · Gate:
            {{ state.attestation.release_gate.decision }}
          </span>
          <span v-else>Ejecuta pr-verdict para emitir sello SHA-256</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">Cobertura Delta (L / B)</div>
        <div class="kpi-value">{{ diffCovLabel }}</div>
        <div class="kpi-meta">
          <span v-if="state.attestation">
            Estado: {{ state.attestation.diff_coverage.status }}
          </span>
          <span v-else>Pendiente de reporte diferencial</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">Breaker-42</div>
        <div class="kpi-value">
          <span class="badge" :class="breakerBadgeClass">{{ breakerStatusText }}</span>
        </div>
        <div class="kpi-meta">
          Streak: {{ state.breakerHealth.maxStreak }} · Oscilaciones:
          {{ state.breakerHealth.totalOscillations }} · Activos:
          {{ state.breakerHealth.activeFindingsCount }}
        </div>
      </article>
    </div>

    <div v-if="state.mode === 'virgin'" class="empty-state">
      <h2>Workspace sin artefactos de certificación todavía</h2>
      <p>
        Ejecuta la certificación QA-11X en contenedores efímeros para poblar
        <code>certify_state.json</code>, <code>session_checkpoint.json</code> y
        <code>pr_verdict_attestation.json</code>.
      </p>
      <code class="cmd-box">make certify &amp;&amp; make pr-verdict</code>
    </div>

    <article class="card">
      <h2 class="card-title">Etapas de Certificación (certify_state.json)</h2>
      <p v-if="state.certifyStages.length === 0" class="kpi-meta">
        No hay etapas registradas en <code>.agents/.cache/certify_state.json</code>.
      </p>
      <div v-else class="table-scroll">
        <table class="data-table" aria-label="Etapas de certify_state.json">
          <thead>
            <tr>
              <th scope="col">Etapa</th>
              <th scope="col">Estado</th>
              <th scope="col" class="num">Activos</th>
              <th scope="col" class="num">Streak</th>
              <th scope="col" class="num">Oscilaciones</th>
              <th scope="col">Último registro</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="stage in state.certifyStages" :key="stage.stage">
              <td class="mono">{{ stage.stage }}</td>
              <td>
                <span class="badge" :class="stageBadgeClass(stage.status)">
                  {{ stageBadgePrefix(stage.status) }} {{ stage.status }}
                </span>
              </td>
              <td class="num">{{ stage.activeCount }}</td>
              <td class="num">{{ stage.maxStreak }}</td>
              <td class="num">{{ stage.oscillations }}</td>
              <td class="mono">{{ stage.lastRecordedAt ?? 'N/A' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>

    <article class="card">
      <h2 class="card-title">Flight Recorder (session_checkpoint.json)</h2>
      <div v-if="state.checkpoint" class="panel-stack">
        <div class="toolbar">
          <span class="badge badge-info">◆ {{ state.checkpoint.task_id }}</span>
          <span
            class="badge"
            :class="
              state.checkpoint.status === 'CERTIFIED_CLEAN' ? 'badge-success' : 'badge-warning'
            "
          >
            {{ state.checkpoint.status === 'CERTIFIED_CLEAN' ? '●' : '▲' }}
            {{ state.checkpoint.status }}
          </span>
          <span class="mono">{{ state.checkpoint.branch }}@{{ state.checkpoint.base_sha }}</span>
        </div>
        <p class="kpi-meta">
          <strong>Paso activo ({{ state.checkpoint.active_step }}):</strong>
          {{ state.checkpoint.intent_140chars }}
        </p>
        <ul class="clean-list" role="list" aria-label="Pasos del checkpoint">
          <li v-for="step in state.checkpoint.completed_steps" :key="'done-' + step">
            <span class="badge badge-success">● DONE</span>
            <span class="mono"> {{ step }}</span>
          </li>
          <li v-for="step in state.checkpoint.planned_steps" :key="'plan-' + step">
            <span class="badge badge-info">◆ PLAN</span>
            <span class="mono"> {{ step }}</span>
          </li>
        </ul>
      </div>
      <p v-else class="kpi-meta">
        No se encontró <code>.agents/.cache/session_checkpoint.json</code>.
      </p>
    </article>

    <article v-if="state.attestation" class="card">
      <h2 class="card-title">Sello Criptográfico (pr_verdict_attestation.json)</h2>
      <p class="mono">SHA-256: {{ state.attestation.attestation_sha256 || 'N/A' }}</p>
      <p v-if="state.attestation.hmac_sha256" class="mono">
        HMAC-SHA256: {{ state.attestation.hmac_sha256 }}
      </p>
      <div v-if="state.attestation.blocking_reasons.length > 0">
        <h3>Motivos de bloqueo</h3>
        <ul class="clean-list" role="list">
          <li v-for="(reason, idx) in state.attestation.blocking_reasons" :key="idx">
            <span class="badge badge-danger">✕</span> {{ reason }}
          </li>
        </ul>
      </div>
    </article>
  </section>
</template>
