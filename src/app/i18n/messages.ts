// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// Zero-dependency bilingual EN/ES dictionary for QA-11X Studio (WCAG 2.1 AA).

import type { StudioLocale } from '../../shared/contracts.js';

export interface StudioMessages {
  readonly readOnlyLabel: string;
  readonly modeDegraded: string;
  readonly modeNominal: string;
  readonly modeVirgin: string;
  readonly refreshBtn: string;
  readonly updatedPrefix: string;
  readonly themeToLight: string;
  readonly themeToDark: string;
  readonly localeToggleLabel: string;
  readonly workspaceLabel: string;
  readonly tablistAria: string;
  readonly tabGates: string;
  readonly tabAst: string;
  readonly tabForensics: string;
  readonly tabSarif: string;
  readonly footerBanner: string;
  readonly footerIdleNotice: string;
  readonly bridgeErrorTitle: string;
  readonly gatesSectionAria: string;
  readonly degradedTitle: string;
  readonly degradedDesc: string;
  readonly kpiTier: string;
  readonly noConfig: string;
  readonly kpiVerdict: string;
  readonly noAttestation: string;
  readonly riskLabel: string;
  readonly gateLabel: string;
  readonly attestationHint: string;
  readonly kpiDiffCov: string;
  readonly statusLabel: string;
  readonly diffPending: string;
  readonly kpiBreaker: string;
  readonly breakerNoData: string;
  readonly breakerBlocked: string;
  readonly breakerClean: string;
  readonly breakerOscillations: string;
  readonly breakerActive: string;
  readonly virginWorkspaceTitle: string;
  readonly virginWorkspaceDesc: string;
  readonly certifyStagesTitle: string;
  readonly noCertifyStages: string;
  readonly colStage: string;
  readonly colStatus: string;
  readonly colActive: string;
  readonly colStreak: string;
  readonly colOscillations: string;
  readonly colLastRecorded: string;
  readonly flightRecorderTitle: string;
  readonly activeStepLabel: string;
  readonly noCheckpoint: string;
  readonly attestationTitle: string;
  readonly integrityValid: string;
  readonly integrityTampered: string;
  readonly integrityUnverified: string;
  readonly tamperedAlert: string;
  readonly manifestShaLabel: string;
  readonly blockingReasonsTitle: string;
  readonly ciGateTitle: string;
  readonly ciGateProvider: string;
  readonly ciGateBlastPlan: string;
  readonly ciGateSavings: string;
  readonly ciGateGraph: string;
  readonly ciGateSkipped: string;
  readonly ciGateExitCode: string;
  readonly astSectionAria: string;
  readonly astWarningsTitle: string;
  readonly astSearchLabel: string;
  readonly astSearchPlaceholder: string;
  readonly astZoomAria: string;
  readonly astZoomOutAria: string;
  readonly astZoomInAria: string;
  readonly astHopLabel: string;
  readonly astNodesUnit: string;
  readonly astEdgesUnit: string;
  readonly astTruncatedPrefix: string;
  readonly astEmptyTitle: string;
  readonly astEmptyBuildHint: string;
  readonly astEmptyFilterHint: string;
  readonly astCanvasAria: string;
  readonly astDetailAria: string;
  readonly astSendFocusBtn: string;
  readonly astFocusRequested: string;
  readonly astSelectPrompt: string;
  readonly astIncomingTitle: string;
  readonly astNoIncoming: string;
  readonly astOutgoingTitle: string;
  readonly astNoOutgoing: string;
  readonly astCyclesTitle: string;
  readonly astNoCycles: string;
  readonly astCycleBadge: string;
  readonly astBoundariesTitle: string;
  readonly astNoBoundariesViolations: string;
  readonly astBoundariesClean: string;
  readonly astPageLabel: string;
  readonly prevBtn: string;
  readonly nextBtn: string;
  readonly noneWord: string;
  readonly forensicsSectionAria: string;
  readonly forensicsWarningsTitle: string;
  readonly forensicsEvents: string;
  readonly forensicsToolCalls: string;
  readonly forensicsTokens: string;
  readonly forensicsFindings: string;
  readonly forensicsNoReport: string;
  readonly forensicsVirginTitle: string;
  readonly forensicsVirginDesc: string;
  readonly forensicsTimelineTitle: string;
  readonly forensicsNoSkills: string;
  readonly forensicsTopToolsTitle: string;
  readonly forensicsNoTools: string;
  readonly forensicsFindingsTitle: string;
  readonly forensicsDimension: string;
  readonly forensicsSeverity: string;
  readonly allOption: string;
  readonly forensicsNoMatches: string;
  readonly forensicsCitationCol: string;
  readonly forensicsDetailCol: string;
  readonly sarifSectionAria: string;
  readonly sarifWarningsTitle: string;
  readonly sarifIgnoreCard: string;
  readonly sarifSuppressedMeta: string;
  readonly sarifTruncatedBadge: string;
  readonly sarifVirginTitle: string;
  readonly sarifVirginDesc: string;
  readonly sarifFilterLabel: string;
  readonly sarifFilterPlaceholder: string;
  readonly sarifFilesUnit: string;
  readonly sarifFindingsUnit: string;
  readonly sarifNoMatches: string;
  readonly sarifRuleCol: string;
  readonly sarifEngineCol: string;
  readonly sarifLocationCol: string;
  readonly sarifMessageCol: string;
  readonly sarifSuppressedTag: string;
  readonly sarifActiveTag: string;
  readonly sarifBaselineTitle: string;
  readonly sarifBaselineActive: string;
  readonly sarifBaselineBaselined: string;
  readonly sarifBaselineExpired: string;
  readonly sarifBaselineForbidden: string;
  readonly sarifBaselinedTag: string;
  readonly sarifExpiredTag: string;
  readonly sarifForbiddenTag: string;
  readonly sarifCodeFlowsSummary: string;
  readonly sarifCodeFlowStepsUnit: string;
  readonly mutationTitle: string;
  readonly mutationModeLabel: string;
  readonly mutationScopeLabel: string;
  readonly cosignBadgeValid: string;
  readonly cosignBadgeInvalid: string;
  readonly cosignBadgeAbsent: string;
  readonly pageOfWord: string;
}

const SESSION_FORENSICS_LABEL = 'Session Forensics';

const ES_MESSAGES: StudioMessages = {
  readOnlyLabel: 'Solo-Lectura',
  modeDegraded: '▲ DEGRADADO',
  modeNominal: '● NOMINAL',
  modeVirgin: '◆ VIRGEN',
  refreshBtn: '🔄 Refrescar',
  updatedPrefix: 'Actualizado',
  themeToLight: 'Dark | Light (Cambiar a Claro)',
  themeToDark: 'Light | Dark (Cambiar a Oscuro)',
  localeToggleLabel: 'EN | ES',
  workspaceLabel: 'Workspace',
  tablistAria: 'Paneles de QA-11X Studio',
  tabGates: 'Gates & Flight Recorder',
  tabAst: 'AST Blast-Radius',
  tabForensics: SESSION_FORENSICS_LABEL,
  tabSarif: 'SARIF & Hygiene',
  footerBanner: 'QA-11X Studio v1.3.0 · Modo Solo-Lectura · SEP-1865 Single-File',
  footerIdleNotice: 'Sin mutaciones en el workspace observado',
  bridgeErrorTitle: '✕ Error de lectura del servidor MCP:',
  gatesSectionAria: 'Gates y Flight Recorder',
  degradedTitle: '▲ Modo degradado detectado:',
  degradedDesc: 'algunos artefactos no pudieron leerse o fueron rechazados por seguridad.',
  kpiTier: 'Tier QA-11X',
  noConfig: 'Sin .qa-11x.json detectado',
  kpiVerdict: 'Veredicto PR',
  noAttestation: 'SIN ATESTACIÓN',
  riskLabel: 'Riesgo',
  gateLabel: 'Gate',
  attestationHint: 'Ejecuta pr-verdict para emitir sello SHA-256',
  kpiDiffCov: 'Cobertura Delta (L / B)',
  statusLabel: 'Estado',
  diffPending: 'Pendiente de reporte diferencial',
  kpiBreaker: 'Breaker-42',
  breakerNoData: '◆ SIN DATOS',
  breakerBlocked: '✕ BLOQUEADO',
  breakerClean: '● LIMPIO',
  breakerOscillations: 'Oscilaciones',
  breakerActive: 'Activos',
  virginWorkspaceTitle: 'Workspace sin artefactos de certificación todavía',
  virginWorkspaceDesc:
    'Ejecuta la certificación QA-11X en contenedores efímeros para poblar certify_state.json, session_checkpoint.json y pr_verdict_attestation.json.',
  certifyStagesTitle: 'Etapas de Certificación (certify_state.json)',
  noCertifyStages: 'No hay etapas registradas en .agents/.cache/certify_state.json.',
  colStage: 'Etapa',
  colStatus: 'Estado',
  colActive: 'Activos',
  colStreak: 'Streak',
  colOscillations: 'Oscilaciones',
  colLastRecorded: 'Último registro',
  flightRecorderTitle: 'Flight Recorder (session_checkpoint.json)',
  activeStepLabel: 'Paso activo',
  noCheckpoint: 'No se encontró .agents/.cache/session_checkpoint.json.',
  attestationTitle: 'Sello Criptográfico (pr_verdict_attestation.json)',
  integrityValid: '● SHA-256 VÁLIDO',
  integrityTampered: '✕ ALTERADO (TAMPERED)',
  integrityUnverified: '▲ SIN VERIFICAR',
  tamperedAlert:
    'Alerta de integridad (solo lectura): el sello attestation_sha256 o manifest_sha256 no coincide con el payload canónico.',
  manifestShaLabel: 'Manifest SHA-256',
  blockingReasonsTitle: 'Motivos de bloqueo',
  ciGateTitle: 'Puerta CI Verificación (ci_gate_result.json)',
  ciGateProvider: 'Proveedor',
  ciGateBlastPlan: 'Plan AST',
  ciGateSavings: 'Ahorro est.',
  ciGateGraph: 'Grafo',
  ciGateSkipped: 'Puertas omitidas',
  ciGateExitCode: 'Código salida',
  astSectionAria: 'Explorador AST Blast-Radius',
  astWarningsTitle: '▲ Advertencias del grafo AST:',
  astSearchLabel: 'Buscar símbolo',
  astSearchPlaceholder: 'Filtrar por función, archivo o tipo...',
  astZoomAria: 'Controles de zoom AST',
  astZoomOutAria: 'Alejar grafo',
  astZoomInAria: 'Acercar grafo',
  astHopLabel: 'Saltos',
  astNodesUnit: 'nodos',
  astEdgesUnit: 'aristas',
  astTruncatedPrefix: 'truncado a',
  astEmptyTitle: 'Sin nodos AST disponibles',
  astEmptyBuildHint:
    'Construye el grafo AST graphify-out/graph.json para visualizar el radio de impacto de símbolos y llamadores.',
  astEmptyFilterHint: 'Ningún símbolo coincide con el filtro actual.',
  astCanvasAria: 'Lienzo SVG de grafo AST (atajos +, -, 0)',
  astDetailAria: 'Detalle del símbolo AST',
  astSendFocusBtn: 'Enviar foco al chat',
  astFocusRequested: 'Foco solicitado para',
  astSelectPrompt:
    'Selecciona un nodo con clic o teclado (Enter/Space) para inspeccionar su radio de impacto.',
  astIncomingTitle: 'Llamadores entrantes',
  astNoIncoming: 'Sin llamadores entrantes.',
  astOutgoingTitle: 'Dependencias salientes',
  astNoOutgoing: 'Sin dependencias salientes.',
  astCyclesTitle: 'Ciclos detectados',
  astNoCycles: 'Sin ciclos dirigidos.',
  astCycleBadge: 'CICLO',
  astBoundariesTitle: 'Violaciones de fronteras (.agents/boundaries.json)',
  astNoBoundariesViolations: 'Sin .agents/boundaries.json configurado.',
  astBoundariesClean: '0 violaciones de fronteras arquitectónicas.',
  astPageLabel: 'Página',
  prevBtn: 'Anterior',
  nextBtn: 'Siguiente',
  noneWord: 'ninguno',
  forensicsSectionAria: SESSION_FORENSICS_LABEL,
  forensicsWarningsTitle: '▲ Advertencias forenses:',
  forensicsEvents: 'Eventos totales',
  forensicsToolCalls: 'Llamadas de tools',
  forensicsTokens: 'Tokens aprox.',
  forensicsFindings: 'Hallazgos forenses',
  forensicsNoReport: 'Sin reporte cargado',
  forensicsVirginTitle: 'Sin reporte de Session Forensics todavía',
  forensicsVirginDesc:
    'Genera un análisis forense de sesión en .agents/.cache/forensics/case.json o .agents/artifacts/ para visualizar la línea de tiempo de skills, top tools y brechas.',
  forensicsTimelineTitle: 'Timeline de Skills',
  forensicsNoSkills: 'Sin skills registradas en la traza.',
  forensicsTopToolsTitle: 'Top Tools',
  forensicsNoTools: 'Sin llamadas de herramientas registradas.',
  forensicsFindingsTitle: 'Hallazgos',
  forensicsDimension: 'Dimensión',
  forensicsSeverity: 'Severidad',
  allOption: 'Todas',
  forensicsNoMatches: 'No existen hallazgos para los filtros seleccionados.',
  forensicsCitationCol: 'Cita (path:line)',
  forensicsDetailCol: 'Detalle',
  sarifSectionAria: 'SARIF e Higiene de Gobernanza',
  sarifWarningsTitle: '▲ Advertencias SARIF:',
  sarifIgnoreCard: 'Supresiones / qa-11x-ignore',
  sarifSuppressedMeta: 'SARIF suprimidos',
  sarifTruncatedBadge: '▲ Límite 400 archivos',
  sarifVirginTitle: 'Sin artefactos SARIF en el workspace',
  sarifVirginDesc:
    'Ejecuta el escaneo estático QA-11X para emitir reportes .sarif en .agents/artifacts/ o .agents/.cache/sarif/.',
  sarifFilterLabel: 'Filtrar regla o archivo',
  sarifFilterPlaceholder: 'Ej. SEC-PATH-01, security.ts...',
  sarifFilesUnit: 'archivo(s) SARIF',
  sarifFindingsUnit: 'hallazgo(s)',
  sarifNoMatches: 'No hay hallazgos SARIF que coincidan con el filtro activo.',
  sarifRuleCol: 'Regla',
  sarifEngineCol: 'Motor',
  sarifLocationCol: 'Ubicación',
  sarifMessageCol: 'Mensaje',
  sarifSuppressedTag: '▲ SUPRIMIDO',
  sarifActiveTag: '● ACTIVO',
  sarifBaselineTitle: 'Baseline SARIF (.agents/sarif-baseline.json)',
  sarifBaselineActive: 'Activos',
  sarifBaselineBaselined: 'En baseline',
  sarifBaselineExpired: 'Expirados',
  sarifBaselineForbidden: 'Prohibidos',
  sarifBaselinedTag: '◆ BASELINE',
  sarifExpiredTag: '▲ EXPIRADO',
  sarifForbiddenTag: '✕ PROHIBIDO',
  sarifCodeFlowsSummary: 'Flujo de datos',
  sarifCodeFlowStepsUnit: 'paso(s)',
  mutationTitle: 'Mutación AST (.agents/.cache/mutation_summary.json)',
  mutationModeLabel: 'Modo',
  mutationScopeLabel: 'Archivos',
  cosignBadgeValid: '● COSIGN SIDECAR VÁLIDO',
  cosignBadgeInvalid: '✕ COSIGN SIDECAR INVÁLIDO',
  cosignBadgeAbsent: '◆ SIN SIDECAR COSIGN',
  pageOfWord: 'de',
};

const EN_MESSAGES: StudioMessages = {
  readOnlyLabel: 'Read-Only',
  modeDegraded: '▲ DEGRADED',
  modeNominal: '● NOMINAL',
  modeVirgin: '◆ VIRGIN',
  refreshBtn: '🔄 Refresh',
  updatedPrefix: 'Updated',
  themeToLight: 'Dark | Light (Switch to Light)',
  themeToDark: 'Light | Dark (Switch to Dark)',
  localeToggleLabel: 'EN | ES',
  workspaceLabel: 'Workspace',
  tablistAria: 'QA-11X Studio panels',
  tabGates: 'Gates & Flight Recorder',
  tabAst: 'AST Blast-Radius',
  tabForensics: SESSION_FORENSICS_LABEL,
  tabSarif: 'SARIF & Hygiene',
  footerBanner: 'QA-11X Studio v1.3.0 · Read-Only Mode · SEP-1865 Single-File',
  footerIdleNotice: 'Zero mutations on the observed workspace',
  bridgeErrorTitle: '✕ MCP server read error:',
  gatesSectionAria: 'Gates and Flight Recorder',
  degradedTitle: '▲ Degraded mode detected:',
  degradedDesc: 'some artifacts could not be read or were rejected by security checks.',
  kpiTier: 'QA-11X Tier',
  noConfig: 'No .qa-11x.json detected',
  kpiVerdict: 'PR Verdict',
  noAttestation: 'NO ATTESTATION',
  riskLabel: 'Risk',
  gateLabel: 'Gate',
  attestationHint: 'Run pr-verdict to emit SHA-256 attestation seal',
  kpiDiffCov: 'Diff Coverage (L / B)',
  statusLabel: 'Status',
  diffPending: 'Pending diff coverage report',
  kpiBreaker: 'Breaker-42',
  breakerNoData: '◆ NO DATA',
  breakerBlocked: '✕ BLOCKED',
  breakerClean: '● CLEAR',
  breakerOscillations: 'Oscillations',
  breakerActive: 'Active',
  virginWorkspaceTitle: 'Workspace has no certification artifacts yet',
  virginWorkspaceDesc:
    'Run QA-11X certification inside ephemeral containers to populate certify_state.json, session_checkpoint.json, and pr_verdict_attestation.json.',
  certifyStagesTitle: 'Certification Stages (certify_state.json)',
  noCertifyStages: 'No stages recorded in .agents/.cache/certify_state.json.',
  colStage: 'Stage',
  colStatus: 'Status',
  colActive: 'Active',
  colStreak: 'Streak',
  colOscillations: 'Oscillations',
  colLastRecorded: 'Last recorded',
  flightRecorderTitle: 'Flight Recorder (session_checkpoint.json)',
  activeStepLabel: 'Active step',
  noCheckpoint: 'No .agents/.cache/session_checkpoint.json found.',
  attestationTitle: 'Cryptographic Seal (pr_verdict_attestation.json)',
  integrityValid: '● SHA-256 VALID',
  integrityTampered: '✕ TAMPERED',
  integrityUnverified: '▲ UNVERIFIED',
  tamperedAlert:
    'Integrity alert (read-only): attestation_sha256 or manifest_sha256 does not match the canonical payload.',
  manifestShaLabel: 'Manifest SHA-256',
  blockingReasonsTitle: 'Blocking reasons',
  ciGateTitle: 'CI Verification Gate (ci_gate_result.json)',
  ciGateProvider: 'Provider',
  ciGateBlastPlan: 'AST Plan',
  ciGateSavings: 'Est. Savings',
  ciGateGraph: 'Graph',
  ciGateSkipped: 'Skipped gates',
  ciGateExitCode: 'Exit code',
  astSectionAria: 'AST Blast-Radius Explorer',
  astWarningsTitle: '▲ AST graph warnings:',
  astSearchLabel: 'Search symbol',
  astSearchPlaceholder: 'Filter by function, file, or kind...',
  astZoomAria: 'AST zoom controls',
  astZoomOutAria: 'Zoom out graph',
  astZoomInAria: 'Zoom in graph',
  astHopLabel: 'Hops',
  astNodesUnit: 'nodes',
  astEdgesUnit: 'edges',
  astTruncatedPrefix: 'truncated to',
  astEmptyTitle: 'No AST nodes available',
  astEmptyBuildHint:
    'Build the AST graph graphify-out/graph.json to inspect symbol blast radius and callers.',
  astEmptyFilterHint: 'No symbol matches the active filter.',
  astCanvasAria: 'AST graph SVG canvas (shortcuts +, -, 0)',
  astDetailAria: 'AST symbol details',
  astSendFocusBtn: 'Send focus to chat',
  astFocusRequested: 'Focus requested for',
  astSelectPrompt: 'Select a node via click or keyboard (Enter/Space) to inspect its blast radius.',
  astIncomingTitle: 'Incoming callers',
  astNoIncoming: 'No incoming callers.',
  astOutgoingTitle: 'Outgoing callees',
  astNoOutgoing: 'No outgoing callees.',
  astCyclesTitle: 'Detected cycles',
  astNoCycles: 'No directed cycles.',
  astCycleBadge: 'CYCLE',
  astBoundariesTitle: 'Boundary violations (.agents/boundaries.json)',
  astNoBoundariesViolations: 'No .agents/boundaries.json configured.',
  astBoundariesClean: '0 architectural boundary violations.',
  astPageLabel: 'Page',
  prevBtn: 'Previous',
  nextBtn: 'Next',
  noneWord: 'none',
  forensicsSectionAria: SESSION_FORENSICS_LABEL,
  forensicsWarningsTitle: '▲ Forensics warnings:',
  forensicsEvents: 'Total events',
  forensicsToolCalls: 'Tool calls',
  forensicsTokens: 'Approx. tokens',
  forensicsFindings: 'Forensic findings',
  forensicsNoReport: 'No report loaded',
  forensicsVirginTitle: 'No Session Forensics report yet',
  forensicsVirginDesc:
    'Generate a session diagnosis under .agents/.cache/forensics/case.json or .agents/artifacts/ to inspect skill timelines, top tools, and evidence gaps.',
  forensicsTimelineTitle: 'Skill Timeline',
  forensicsNoSkills: 'No skills recorded in trace.',
  forensicsTopToolsTitle: 'Top Tools',
  forensicsNoTools: 'No tool calls recorded.',
  forensicsFindingsTitle: 'Findings',
  forensicsDimension: 'Dimension',
  forensicsSeverity: 'Severity',
  allOption: 'All',
  forensicsNoMatches: 'No findings match the active filters.',
  forensicsCitationCol: 'Citation (path:line)',
  forensicsDetailCol: 'Detail',
  sarifSectionAria: 'SARIF and Governance Hygiene',
  sarifWarningsTitle: '▲ SARIF warnings:',
  sarifIgnoreCard: 'Suppressions / qa-11x-ignore',
  sarifSuppressedMeta: 'SARIF suppressed',
  sarifTruncatedBadge: '▲ 400-file scan cap',
  sarifVirginTitle: 'No SARIF artifacts in workspace',
  sarifVirginDesc:
    'Run the QA-11X static audit to emit .sarif reports under .agents/artifacts/ or .agents/.cache/sarif/.',
  sarifFilterLabel: 'Filter rule or file',
  sarifFilterPlaceholder: 'e.g. SEC-PATH-01, security.ts...',
  sarifFilesUnit: 'SARIF file(s)',
  sarifFindingsUnit: 'finding(s)',
  sarifNoMatches: 'No SARIF findings match the active filter.',
  sarifRuleCol: 'Rule',
  sarifEngineCol: 'Engine',
  sarifLocationCol: 'Location',
  sarifMessageCol: 'Message',
  sarifSuppressedTag: '▲ SUPPRESSED',
  sarifActiveTag: '● ACTIVE',
  sarifBaselineTitle: 'SARIF Baseline (.agents/sarif-baseline.json)',
  sarifBaselineActive: 'Active',
  sarifBaselineBaselined: 'Baselined',
  sarifBaselineExpired: 'Expired',
  sarifBaselineForbidden: 'Forbidden',
  sarifBaselinedTag: '◆ BASELINED',
  sarifExpiredTag: '▲ EXPIRED',
  sarifForbiddenTag: '✕ FORBIDDEN',
  sarifCodeFlowsSummary: 'Data flow',
  sarifCodeFlowStepsUnit: 'step(s)',
  mutationTitle: 'AST Mutation (.agents/.cache/mutation_summary.json)',
  mutationModeLabel: 'Mode',
  mutationScopeLabel: 'Files',
  cosignBadgeValid: '● COSIGN SIDECAR VALID',
  cosignBadgeInvalid: '✕ COSIGN SIDECAR INVALID',
  cosignBadgeAbsent: '◆ NO COSIGN SIDECAR',
  pageOfWord: 'of',
};

export function normalizeStudioLocale(raw: unknown): StudioLocale | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (primary === 'en') {
    return 'en';
  }
  return primary === 'es' ? 'es' : null;
}

export function resolveStudioLocale(
  manualLocale: StudioLocale | null,
  hostLocale: StudioLocale | null,
  workspaceLang: string | undefined
): StudioLocale {
  return manualLocale ?? hostLocale ?? normalizeStudioLocale(workspaceLang) ?? 'es';
}

export function getStudioMessages(locale: StudioLocale): StudioMessages {
  return locale === 'en' ? EN_MESSAGES : ES_MESSAGES;
}
