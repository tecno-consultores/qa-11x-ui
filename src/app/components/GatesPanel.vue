<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->
<script setup lang="ts">
import { computed } from 'vue';
import type {
  AttestationIntegrity,
  StudioLocale,
  WorkspaceStatePayload,
} from '../../shared/contracts.js';
import { getStudioMessages } from '../i18n/messages.js';

const props = defineProps<{
  state: WorkspaceStatePayload;
  locale?: StudioLocale;
}>();

const VERDICT_MERGE_OK = 'APTO PARA MERGE';
const VERDICT_BLOCKED = 'BLOQUEADO';
const BADGE_SUCCESS = 'badge-success';
const BADGE_DANGER = 'badge-danger';
const BADGE_WARNING = 'badge-warning';
const BADGE_INFO = 'badge-info';

const msg = computed(() => getStudioMessages(props.locale ?? 'es'));
const tierLabel = computed(() => (props.state.config?.tier ?? 'standard').toUpperCase());
const verdictText = computed(() => props.state.attestation?.verdict ?? msg.value.noAttestation);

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

function formatNullablePct(val: number | null): string {
  return val === null ? 'N/A' : `${val.toFixed(1)}%`;
}

const diffCovLabel = computed(() => {
  const diff = props.state.attestation?.diff_coverage;
  if (!diff) {
    return 'N/A';
  }
  return `${formatNullablePct(diff.line_coverage_pct)} / ${formatNullablePct(diff.branch_coverage_pct)}`;
});

const breakerBadgeClass = computed(() => {
  if (!props.state.breakerHealth.hasData) {
    return BADGE_INFO;
  }
  return props.state.breakerHealth.blocked ? BADGE_DANGER : BADGE_SUCCESS;
});

const breakerStatusText = computed(() => {
  if (!props.state.breakerHealth.hasData) {
    return msg.value.breakerNoData;
  }
  return props.state.breakerHealth.blocked ? msg.value.breakerBlocked : msg.value.breakerClean;
});

const INTEGRITY_CLASS_MAP: Readonly<Record<AttestationIntegrity, string>> = {
  valid: BADGE_SUCCESS,
  tampered: BADGE_DANGER,
  unverified: BADGE_WARNING,
};

function integrityBadgeClass(integrity: AttestationIntegrity): string {
  return INTEGRITY_CLASS_MAP[integrity];
}

function integrityBadgeLabel(integrity: AttestationIntegrity): string {
  if (integrity === 'valid') {
    return msg.value.integrityValid;
  }
  return integrity === 'tampered' ? msg.value.integrityTampered : msg.value.integrityUnverified;
}

function ciVerdictClass(verdict: string): string {
  const upper = verdict.toUpperCase();
  if (upper === 'PASS') {
    return BADGE_SUCCESS;
  }
  return upper === 'FAIL' ? BADGE_DANGER : BADGE_WARNING;
}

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

function mutationStatusClass(status: string): string {
  const upper = status.toUpperCase();
  if (upper === 'PASSED') {
    return BADGE_SUCCESS;
  }
  return upper === 'FAILED' ? BADGE_DANGER : BADGE_INFO;
}

const cosignBadgeClass = computed(() => {
  const sidecar = props.state.cosignSidecar;
  if (!sidecar?.present) {
    return BADGE_INFO;
  }
  return sidecar.validBundle ? BADGE_SUCCESS : BADGE_DANGER;
});

const cosignBadgeLabel = computed(() => {
  const sidecar = props.state.cosignSidecar;
  if (!sidecar?.present) {
    return msg.value.cosignBadgeAbsent;
  }
  return sidecar.validBundle ? msg.value.cosignBadgeValid : msg.value.cosignBadgeInvalid;
});
</script>

<template>
  <section class="panel-stack" :aria-label="msg.gatesSectionAria">
    <div v-if="state.warnings.length > 0" class="alert-banner" role="alert">
      <strong>{{ msg.degradedTitle }}</strong> {{ msg.degradedDesc }}
      <ul>
        <li v-for="(warn, idx) in state.warnings" :key="idx">{{ warn }}</li>
      </ul>
    </div>

    <div class="kpi-grid">
      <article class="card">
        <div class="kpi-label">{{ msg.kpiTier }}</div>
        <div class="kpi-value">{{ tierLabel }}</div>
        <div class="kpi-meta">
          <span v-if="state.config">
            Schema v{{ state.config.schemaVersion ?? 'N/A' }} ·
            {{ state.config.stacks.join(', ') || 'general' }}
          </span>
          <span v-else>{{ msg.noConfig }}</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">{{ msg.kpiVerdict }}</div>
        <div class="kpi-value">
          <span class="badge" :class="verdictClass">{{ verdictIcon }} {{ verdictText }}</span>
        </div>
        <div class="kpi-meta">
          <span v-if="state.attestation">
            {{ msg.riskLabel }}: {{ state.attestation.risk_level }} · {{ msg.gateLabel }}:
            {{ state.attestation.release_gate.decision }}
          </span>
          <span v-else>{{ msg.attestationHint }}</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">{{ msg.kpiDiffCov }}</div>
        <div class="kpi-value">{{ diffCovLabel }}</div>
        <div class="kpi-meta">
          <span v-if="state.attestation">
            {{ msg.statusLabel }}: {{ state.attestation.diff_coverage.status }}
          </span>
          <span v-else>{{ msg.diffPending }}</span>
        </div>
      </article>

      <article class="card">
        <div class="kpi-label">{{ msg.kpiBreaker }}</div>
        <div class="kpi-value">
          <span class="badge" :class="breakerBadgeClass">{{ breakerStatusText }}</span>
        </div>
        <div class="kpi-meta">
          Streak: {{ state.breakerHealth.maxStreak }} · {{ msg.breakerOscillations }}:
          {{ state.breakerHealth.totalOscillations }} · {{ msg.breakerActive }}:
          {{ state.breakerHealth.activeFindingsCount }}
        </div>
      </article>
    </div>

    <div v-if="state.mode === 'virgin'" class="empty-state">
      <h2>{{ msg.virginWorkspaceTitle }}</h2>
      <p>{{ msg.virginWorkspaceDesc }}</p>
      <code class="cmd-box">make certify &amp;&amp; make pr-verdict</code>
    </div>

    <article v-if="state.ciGateResult" class="card" data-testid="ci-gate-card">
      <div class="toolbar" style="margin-bottom: 8px">
        <h2 class="card-title" style="margin: 0; margin-right: auto">{{ msg.ciGateTitle }}</h2>
        <span class="badge" :class="ciVerdictClass(state.ciGateResult.verdict)">
          {{ state.ciGateResult.verdict }}
        </span>
        <span class="badge badge-info">v{{ state.ciGateResult.schema_version }}</span>
      </div>
      <p class="kpi-meta mono">
        {{ msg.ciGateProvider }}: {{ state.ciGateResult.provider }} · Tier:
        {{ state.ciGateResult.tier }} · {{ msg.ciGateBlastPlan }}:
        {{ state.ciGateResult.blast_plan_tier }} · {{ msg.ciGateSavings }}:
        {{ state.ciGateResult.estimated_savings_pct }}% · {{ msg.ciGateGraph }}:
        {{ state.ciGateResult.graph }} · {{ msg.ciGateSkipped }}:
        {{ state.ciGateResult.skipped_gates }} · {{ msg.ciGateExitCode }}:
        {{ state.ciGateResult.exit_code }}
      </p>
    </article>

    <article v-if="state.mutationSummary" class="card" data-testid="mutation-summary-card">
      <div class="toolbar" style="margin-bottom: 8px">
        <h2 class="card-title" style="margin: 0; margin-right: auto">{{ msg.mutationTitle }}</h2>
        <span
          class="badge"
          data-testid="mutation-status-badge"
          :class="mutationStatusClass(state.mutationSummary.status)"
        >
          {{ state.mutationSummary.status }}
        </span>
        <span class="badge badge-info" data-testid="mutation-msi-badge">
          MSI: {{ formatNullablePct(state.mutationSummary.msiPct) }}
        </span>
      </div>
      <p class="kpi-meta mono">
        {{ msg.mutationModeLabel }}: {{ state.mutationSummary.mode }} ·
        {{ msg.mutationScopeLabel }}:
        {{ state.mutationSummary.scopeFilesCount }}
      </p>
    </article>

    <article class="card">
      <h2 class="card-title">{{ msg.certifyStagesTitle }}</h2>
      <p v-if="state.certifyStages.length === 0" class="kpi-meta">{{ msg.noCertifyStages }}</p>
      <div v-else class="table-scroll" tabindex="0">
        <table class="data-table" :aria-label="msg.certifyStagesTitle">
          <thead>
            <tr>
              <th scope="col">{{ msg.colStage }}</th>
              <th scope="col">{{ msg.colStatus }}</th>
              <th scope="col" class="num">{{ msg.colActive }}</th>
              <th scope="col" class="num">{{ msg.colStreak }}</th>
              <th scope="col" class="num">{{ msg.colOscillations }}</th>
              <th scope="col">{{ msg.colLastRecorded }}</th>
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
      <h2 class="card-title">{{ msg.flightRecorderTitle }}</h2>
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
          <strong>{{ msg.activeStepLabel }} ({{ state.checkpoint.active_step }}):</strong>
          {{ state.checkpoint.intent_140chars }}
        </p>
        <ul class="clean-list" role="list" :aria-label="msg.flightRecorderTitle">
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
      <p v-else class="kpi-meta">{{ msg.noCheckpoint }}</p>
    </article>

    <article v-if="state.attestation" class="card">
      <div class="toolbar" style="margin-bottom: 8px">
        <h2 class="card-title" style="margin: 0; margin-right: auto">{{ msg.attestationTitle }}</h2>
        <span
          class="badge"
          data-testid="attestation-integrity-badge"
          :class="integrityBadgeClass(state.attestation.integrity)"
        >
          {{ integrityBadgeLabel(state.attestation.integrity) }}
        </span>
        <span
          v-if="state.cosignSidecar"
          class="badge"
          data-testid="cosign-sidecar-badge"
          :class="cosignBadgeClass"
        >
          {{ cosignBadgeLabel }}
        </span>
      </div>
      <div
        v-if="state.attestation.integrity === 'tampered'"
        class="alert-banner"
        role="alert"
        style="margin-bottom: 8px"
      >
        {{ msg.tamperedAlert }}
      </div>
      <p class="mono">SHA-256: {{ state.attestation.attestation_sha256 || 'N/A' }}</p>
      <p class="mono">
        {{ msg.manifestShaLabel }}: {{ state.attestation.manifest_sha256 ?? 'N/A' }}
      </p>
      <p v-if="state.attestation.hmac_sha256" class="mono">
        HMAC-SHA256: {{ state.attestation.hmac_sha256 }}
      </p>
      <div v-if="state.attestation.blocking_reasons.length > 0">
        <h3>{{ msg.blockingReasonsTitle }}</h3>
        <ul class="clean-list" role="list">
          <li v-for="(reason, idx) in state.attestation.blocking_reasons" :key="idx">
            <span class="badge badge-danger">✕</span> {{ reason }}
          </li>
        </ul>
      </div>
    </article>
  </section>
</template>
